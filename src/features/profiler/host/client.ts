import { createLogger } from '@/core/log';
import { join } from '@/platform/path';
import { platform } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { isTrusted } from '@/features/trust/trustCore';
import { patchHostState, useProfilerHost, type HostStatus } from '../store/hostStore';
import { STRINGS } from '../strings';
import { classifyStartFailure } from './classify';
import { locateHost } from './locate';
import { noteRam } from '../model/lowMemory';
import { ERROR_HINTS, MAX_LINE_BYTES, MIN_PROTOCOL_VERSION, parseHostLine, PROTOCOL_VERSION, type EnvCheckResult, type HelloResult, type RequestType, type Requests } from './protocol';
import { spawnTransport, type HostTransport } from './transport';

const log = createLogger('profiler.host');
const HELLO_TIMEOUT_MS = 20_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const CRASH_WINDOW_MS = 5 * 60_000;
const MAX_CRASHES = 3;
const MAX_BAD_LINES = 10;
/** How long a host that accepted `shutdown` may take to exit before it is killed. */
const EXIT_GRACE_MS = 10_000;
const STDERR_KEEP = 4096;

export class ProfilerError extends Error {
  readonly hint: string;
  constructor(readonly code: string, message: string, hint?: string) {
    super(message);
    this.name = 'ProfilerError';
    this.hint = hint || ERROR_HINTS[code] || '';
  }
}

const STATUS_OF: Record<string, HostStatus> = { E_HOST_MISSING: 'missing', E_NOT_TRUSTED: 'untrusted', E_DISABLED: 'disabled', E_UNSUPPORTED_RUNTIME: 'unsupported' };

export interface ClientDeps {
  isTrusted(): boolean;
  isEnabled(): boolean;
  idleMinutes(): number;
  now(): number;
}

const defaultDeps: ClientDeps = {
  isTrusted: () => isTrusted(),
  isEnabled: () => getSetting<boolean>('profiler.enabled') !== false,
  idleMinutes: () => getSetting<number>('profiler.idleStopMinutes') || 3,
  // Monotonic: a clock change must not freeze the crash-loop window.
  now: () => performance.now(),
};

interface Pending { resolve(v: unknown): void; reject(e: Error): void; cleanup(): void }

export interface RequestOptions { timeoutMs?: number; signal?: AbortSignal }

/** Single-instance client of ProfilerHost: lifecycle, request correlation, cancellation, live samples, restarts, idle stop. */
export class ProfilerHostClient {
  private readonly deps: ClientDeps;
  private factory: (() => Promise<HostTransport>) | null = null;
  private t: HostTransport | null = null;
  private hello: HelloResult | null = null;
  private starting: Promise<HelloResult> | null = null;
  /** Bumped by every stop, so a start that is still in flight knows it was abandoned. */
  private generation = 0;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly crashes: number[] = [];
  private badLines = 0;
  private stderr = '';
  private exitCode: number | null = null;
  private visible = false;
  private holds = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly events = new Map<string, Set<(data: unknown) => void>>();
  private liveLatest: { data: unknown } | null = null;
  private liveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Live samples replaced before the UI consumed them (latest wins). */
  droppedSamples = 0;

  constructor(deps: Partial<ClientDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps };
  }

  /** Test seam: replaces process spawning. */
  setTransportFactory(f: (() => Promise<HostTransport>) | null): void {
    this.factory = f;
  }

  get running(): boolean {
    return this.t !== null && this.hello !== null;
  }

  /** Why the host may not be used right now. Checked on every request: trust can be revoked while a host is running. */
  private refusal(): ProfilerError | null {
    if (!this.deps.isEnabled()) return new ProfilerError('E_DISABLED', STRINGS.host.disabled);
    // Profiling runs workspace code; the trust guard would also refuse to spawn the host.
    if (!this.deps.isTrusted()) return new ProfilerError('E_NOT_TRUSTED', STRINGS.host.untrusted);
    return null;
  }

  ensureStarted(): Promise<HelloResult> {
    const refused = this.refusal();
    if (refused) return this.stop(refused.code).then(() => { throw this.fail(refused); });
    if (this.hello && this.t) return Promise.resolve(this.hello);
    if (!this.starting) {
      const p: Promise<HelloResult> = this.start().finally(() => { if (this.starting === p) this.starting = null; });
      this.starting = p;
    }
    return this.starting;
  }

  private fail(error: ProfilerError): ProfilerError {
    patchHostState({ status: STATUS_OF[error.code] ?? 'failed', message: error.message, hint: error.hint, hello: undefined });
    return error;
  }

  private async start(): Promise<HelloResult> {
    const now = this.deps.now();
    while (this.crashes.length && now - (this.crashes[0] ?? 0) > CRASH_WINDOW_MS) this.crashes.shift();
    if (this.crashes.length >= MAX_CRASHES) throw this.fail(new ProfilerError('E_HOST_EXITED', STRINGS.host.crashLoop));

    const generation = this.generation;
    patchHostState({ status: 'starting', message: undefined, hint: undefined });
    let transport: HostTransport;
    try {
      if (this.factory) transport = await this.factory();
      else {
        const cmd = await locateHost(getSetting<string>('profiler.hostPath') ?? '');
        if (!cmd) throw new ProfilerError('E_HOST_MISSING', STRINGS.host.missing);
        patchHostState({ path: cmd.path });
        transport = await spawnTransport(cmd);
      }
    } catch (e) {
      if (e instanceof ProfilerError) throw this.fail(e);
      const why = classifyStartFailure(null, '', e instanceof Error ? e.message : String(e));
      throw this.fail(new ProfilerError(why.code, `${why.message} ${e instanceof Error ? e.message : String(e)}`, why.hint));
    }
    if (generation !== this.generation) {
      void transport.kill();
      throw new ProfilerError('E_CANCELLED', STRINGS.host.stopped);
    }
    this.t = transport;
    this.stderr = '';
    this.exitCode = null;
    this.badLines = 0;
    transport.onMessage((l) => this.onLine(transport, l));
    transport.onStderr((s) => { this.stderr = (this.stderr + s).slice(-STDERR_KEEP); });
    transport.onExit((code, reason) => this.onExit(transport, code, reason));
    try {
      const h = await this.send('hello', { protocolMin: MIN_PROTOCOL_VERSION, protocolMax: PROTOCOL_VERSION, client: { name: 'kekenik', version: '1' } }, { timeoutMs: HELLO_TIMEOUT_MS });
      if (!(h.protocolVersion >= MIN_PROTOCOL_VERSION && h.protocolVersion <= PROTOCOL_VERSION)) throw new ProfilerError('E_PROTOCOL_VERSION', STRINGS.host.wrongVersion);
      this.hello = h;
      patchHostState({ status: 'ready', hello: h, message: undefined, hint: undefined });
      this.armIdle();
      return h;
    } catch (e) {
      const error = e instanceof ProfilerError ? e : new ProfilerError('E_HOST_EXITED', String(e));
      if (this.t === transport) {
        this.drop();
        await transport.kill();
      }
      // An intentional stop during the handshake is not a failure.
      if (generation !== this.generation) throw new ProfilerError('E_CANCELLED', STRINGS.host.stopped);
      const tail = this.stderr.trim().slice(-600);
      // Protocol errors already say what is wrong; a host that died while starting needs a diagnosis.
      const why = error.code === 'E_HOST_EXITED' ? classifyStartFailure(this.exitCode, this.stderr, error.message) : null;
      const message = why ? `${why.message} ${error.message}` : error.message;
      throw this.fail(new ProfilerError(why?.code ?? error.code, tail ? `${message}\n${tail}` : message, why?.hint || error.hint));
    }
  }

  private onLine(from: HostTransport, line: string): void {
    if (from !== this.t) return;
    const m = parseHostLine(line);
    if (m.kind === 'invalid') {
      log.warn(`ignored a line from the host: ${m.reason}`);
      if (++this.badLines >= MAX_BAD_LINES) this.onExit(from, null, 'too many invalid messages');
      return;
    }
    this.badLines = 0;
    if (m.kind === 'event') {
      if (m.event === 'live.sample') this.queueLive(m.data);
      else this.dispatch(m.event, m.data);
      return;
    }
    if (m.id === null) return void log.warn(`host error without request id: ${m.ok ? '' : m.error.message}`);
    const p = this.pending.get(m.id);
    if (!p) return; // timed out or cancelled
    this.pending.delete(m.id);
    p.cleanup();
    if (m.ok) {
      // Every `env.check` answer feeds low-memory mode.
      const ram = (m.result as Partial<EnvCheckResult> | null)?.ram;
      if (ram) noteRam(ram);
      p.resolve(m.result);
    }
    else p.reject(new ProfilerError(m.error.code, m.error.message, m.error.hint));
    this.armIdle();
  }

  private onExit(from: HostTransport, code: number | null, reason?: string): void {
    if (from !== this.t) return; // an intentional stop already detached it
    this.crashes.push(this.deps.now());
    this.exitCode = code;
    const message = `${STRINGS.host.crashed} (${reason ?? `exit code ${code ?? 'unknown'}`})`;
    log.warn(`${message} ${this.stderr.trim().slice(-600)}`);
    this.drop();
    void from.kill();
    this.failPending(new ProfilerError('E_HOST_EXITED', message));
    this.fail(new ProfilerError('E_HOST_EXITED', message));
    // No background restart: the next request starts a fresh host (at most MAX_CRASHES per CRASH_WINDOW_MS).
  }

  /** Forgets the current process and every timer tied to it. */
  private drop(): void {
    this.t = null;
    this.hello = null;
    this.liveLatest = null;
    if (this.liveTimer) clearTimeout(this.liveTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.liveTimer = null;
    this.idleTimer = null;
  }

  private failPending(error: ProfilerError): void {
    const all = [...this.pending.values()];
    this.pending.clear();
    for (const p of all) { p.cleanup(); p.reject(error); }
  }

  private send<K extends RequestType>(type: K, params: Requests[K]['params'], o: RequestOptions = {}): Promise<Requests[K]['result']> {
    const t = this.t;
    if (!t) return Promise.reject(new ProfilerError('E_HOST_EXITED', STRINGS.host.stopped));
    if (o.signal?.aborted) return Promise.reject(new ProfilerError('E_CANCELLED', STRINGS.host.cancelled));
    const id = this.nextId++;
    const line = JSON.stringify({ v: PROTOCOL_VERSION, id, type, params });
    if (line.length * 3 > MAX_LINE_BYTES && new TextEncoder().encode(line).length > MAX_LINE_BYTES) return Promise.reject(new ProfilerError('E_TOO_LARGE', `${type}: request is larger than 1 MB.`));
    return new Promise((resolve, reject) => {
      const give = (error: ProfilerError): void => {
        if (!this.pending.delete(id)) return;
        cleanup();
        // Ask the host to stop working on it; the answer is ignored.
        if (this.t === t) t.send(JSON.stringify({ v: PROTOCOL_VERSION, id: this.nextId++, type: 'cancel', params: { targetId: id } }));
        reject(error);
        this.armIdle();
      };
      const onAbort = (): void => give(new ProfilerError('E_CANCELLED', STRINGS.host.cancelled));
      const timer = setTimeout(() => give(new ProfilerError('E_TIMEOUT', `${type} timed out.`)), o.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const cleanup = (): void => { clearTimeout(timer); o.signal?.removeEventListener('abort', onAbort); };
      o.signal?.addEventListener('abort', onAbort);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, cleanup });
      t.send(line);
    });
  }

  /** Starts the host if needed, then sends one request. */
  async request<K extends RequestType>(type: K, params: Requests[K]['params'], o: RequestOptions = {}): Promise<Requests[K]['result']> {
    await this.ensureStarted();
    return this.send(type, params, o);
  }

  on(event: string, cb: (data: unknown) => void): () => void {
    let set = this.events.get(event);
    if (!set) this.events.set(event, (set = new Set()));
    set.add(cb);
    return () => void set.delete(cb);
  }

  private dispatch(event: string, data: unknown): void {
    this.events.get(event)?.forEach((cb) => cb(data));
  }

  /** Back-pressure: at most one live sample waits for the UI; newer ones replace it. */
  private queueLive(data: unknown): void {
    if (this.liveLatest) this.droppedSamples++;
    this.liveLatest = { data };
    this.liveTimer ??= setTimeout(() => {
      this.liveTimer = null;
      const next = this.liveLatest;
      this.liveLatest = null;
      if (next) this.dispatch('live.sample', next.data);
    }, 0);
  }

  /** A profiler view became visible / hidden. Hidden and idle for N minutes ⇒ the host is stopped. */
  setVisible(v: boolean): void {
    this.visible = v;
    this.armIdle();
  }

  /** Keeps the host alive while something long-running (a recording) needs it. Returns the release function. */
  hold(): () => void {
    this.holds++;
    this.armIdle();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holds--;
      this.armIdle();
    };
  }

  private armIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (!this.t || this.visible || this.holds > 0 || this.pending.size > 0) return;
    this.idleTimer = setTimeout(() => void this.stop('idle'), Math.max(1, this.deps.idleMinutes()) * 60_000);
  }

  async envCheck(): Promise<EnvCheckResult> {
    patchHostState({ checking: true });
    try {
      let dataDir: string | null = null;
      try { dataDir = join((await platform().system.info()).appDataDir, 'profiler'); } catch { /* unknown: disk is then not checked */ }
      const env = await this.request('env.check', { dataDir });
      patchHostState({ env });
      return env;
    } finally {
      patchHostState({ checking: false });
    }
  }

  /** Graceful stop: `shutdown`, wait for the host to exit, kill only the host if it does not. */
  async stop(reason = 'stop'): Promise<void> {
    this.generation++;
    this.starting = null;
    const t = this.t;
    let acknowledged = false;
    if (t) {
      log.info(`stopping the profiler host (${reason})`);
      if (this.hello) {
        try { await this.send('shutdown', undefined, { timeoutMs: 800 }); acknowledged = true; } catch { /* killed below */ }
      }
      if (this.t === t) this.drop();
      this.failPending(new ProfilerError('E_HOST_EXITED', STRINGS.host.stopped));
    }
    // Before waiting for the old process: a request made meanwhile starts a new host with its own status.
    const status = useProfilerHost.getState().status;
    if (status === 'ready' || status === 'starting') patchHostState({ status: 'stopped', hello: undefined });
    await t?.kill(acknowledged ? EXIT_GRACE_MS : 0);
  }

  /** User-triggered: forgets earlier crashes and starts a fresh host. */
  async restart(): Promise<HelloResult> {
    await this.stop('restart');
    this.crashes.length = 0;
    return this.ensureStarted();
  }

  /** App exit: best effort (the job object kills the process tree anyway). */
  dispose(): void {
    const t = this.t;
    this.drop();
    if (t) void t.kill();
  }
}

export const profilerHost = new ProfilerHostClient();
if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => profilerHost.dispose());
