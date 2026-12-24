// Main-thread side of the worker protocol: lazy start, document replay after a crash, cancellation, staleness and
// idle shutdown. The transport is injected so that all of this is tested without a real Worker.
import type { ContentChange, FromServer, IncludeAnswer, ServerSettings, TargetChoice, ToServer, WantedInclude, MarkerDto, IRange } from './protocol';

export interface Transport {
  post(message: ToServer): void;
  onMessage(listener: (message: FromServer) => void): void;
  onCrash(listener: (reason: string) => void): void;
  terminate(): void;
}

export interface ClientDocument {
  uri: string;
  path: string;
  version(): number;
  text(): string;
  target: TargetChoice;
}

export interface ClientEvents {
  diagnostics(uri: string, version: number, markers: MarkerDto[], inactive: IRange[], target: string): void;
  resolveIncludes(wanted: WantedInclude[]): Promise<IncludeAnswer[]>;
  warn(message: string): void;
}

export const IDLE_TERMINATE_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 4_000;
const MAX_BACKOFF_MS = 30_000;

interface Pending {
  resolve(value: unknown): void;
  done(): void;
}

export interface CancelToken {
  isCancellationRequested: boolean;
  onCancellationRequested(listener: () => void): { dispose(): void };
}

export class GlslClient {
  private transport: Transport | null = null;
  private readonly docs = new Map<string, ClientDocument>();
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private settings: ServerSettings;
  private activeUri = '';
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private crashes = 0;
  private disposed = false;

  constructor(private readonly create: () => Transport, private readonly events: ClientEvents, settings: ServerSettings) {
    this.settings = settings;
  }

  get running(): boolean {
    return this.transport !== null;
  }

  get openCount(): number {
    return this.docs.size;
  }

  private send(message: ToServer): void {
    this.transport?.post(message);
  }

  private start(): void {
    if (this.transport || this.disposed || this.restartTimer) return;
    const transport = this.create();
    this.transport = transport;
    transport.onMessage((m) => this.receive(transport, m));
    transport.onCrash((reason) => this.crashed(transport, reason));
    this.send({ v: 1, type: 'config', settings: this.settings });
    for (const doc of this.docs.values()) this.sendOpen(doc);
    if (this.activeUri) this.send({ v: 1, type: 'active', uri: this.activeUri });
  }

  private stop(): void {
    this.transport?.terminate();
    this.transport = null;
    for (const p of [...this.pending.values()]) {
      p.done();
      p.resolve(null);
    }
    this.pending.clear();
  }

  private crashed(transport: Transport, reason: string): void {
    if (transport !== this.transport) return;
    this.events.warn(`GLSL analysis worker crashed: ${reason}`);
    this.stop();
    const delay = Math.min(MAX_BACKOFF_MS, 500 * 2 ** this.crashes++);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.docs.size) this.start();
    }, delay);
  }

  private receive(transport: Transport, message: FromServer): void {
    if (transport !== this.transport) return;
    if (message.type === 'response') {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      pending.done();
      if (message.error) this.events.warn(message.error);
      this.crashes = 0;
      pending.resolve(message.stale ? null : message.result);
    } else if (message.type === 'diagnostics') {
      const doc = this.docs.get(message.uri);
      // Results for an older version would draw squiggles in the wrong place.
      if (doc && doc.version() === message.version) this.events.diagnostics(message.uri, message.version, message.markers, message.inactive, message.target);
    } else {
      void this.events
        .resolveIncludes(message.wanted)
        .catch(() => message.wanted.map((w) => ({ key: w.key, path: null, text: null })))
        .then((answers) => {
          if (transport === this.transport) this.send({ v: 1, type: 'includes', answers });
        });
    }
  }

  private sendOpen(doc: ClientDocument): void {
    this.send({ v: 1, type: 'open', uri: doc.uri, path: doc.path, version: doc.version(), text: doc.text(), target: doc.target });
  }

  open(doc: ClientDocument): void {
    this.docs.set(doc.uri, doc);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (this.transport) this.sendOpen(doc);
    else this.start();
  }

  change(uri: string, changes: ContentChange[]): void {
    const doc = this.docs.get(uri);
    if (!doc) return;
    const sorted = [...changes].sort((a, b) => b.offset - a.offset);
    // Equal offsets cannot be replayed reliably one after another: resend the whole text.
    if (sorted.some((c, i) => i > 0 && c.offset === sorted[i - 1].offset)) this.sendOpen(doc);
    else this.send({ v: 1, type: 'change', uri, version: doc.version(), changes: sorted });
  }

  retarget(uri: string, target: TargetChoice): void {
    const doc = this.docs.get(uri);
    if (!doc) return;
    doc.target = target;
    this.send({ v: 1, type: 'retarget', uri, target });
  }

  setActive(uri: string): void {
    if (uri === this.activeUri) return;
    this.activeUri = uri;
    this.send({ v: 1, type: 'active', uri });
  }

  configure(settings: ServerSettings): void {
    this.settings = settings;
    this.send({ v: 1, type: 'config', settings });
  }

  filesChanged(paths: string[]): void {
    this.send({ v: 1, type: 'filesChanged', paths });
  }

  close(uri: string): void {
    if (!this.docs.delete(uri)) return;
    this.send({ v: 1, type: 'close', uri });
    if (this.docs.size === 0) this.idleTimer = setTimeout(() => this.stop(), IDLE_TERMINATE_MS);
  }

  /** Resolves with null when cancelled, stale, timed out or the worker is unavailable; it never rejects. */
  request<T>(method: string, uri: string, params: unknown = {}, token?: CancelToken): Promise<T | null> {
    const doc = this.docs.get(uri);
    if (uri && !doc) return Promise.resolve(null);
    if (token?.isCancellationRequested) return Promise.resolve(null);
    this.start();
    if (!this.transport) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise<T | null>((resolve) => {
      const give = (): void => {
        if (!this.pending.delete(id)) return;
        entry.done();
        this.send({ v: 1, type: 'cancel', id });
        resolve(null);
      };
      const timer = setTimeout(give, REQUEST_TIMEOUT_MS);
      const sub = token?.onCancellationRequested(give);
      const entry: Pending = {
        resolve: (value) => resolve(value as T | null),
        done: () => {
          clearTimeout(timer);
          sub?.dispose();
        },
      };
      this.pending.set(id, entry);
      this.send({ v: 1, type: 'request', id, method, uri, version: doc?.version() ?? 0, params });
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.idleTimer = null;
    this.restartTimer = null;
    this.docs.clear();
    this.stop();
  }
}
