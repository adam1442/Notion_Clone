import type { LanguageServerHost, LanguageServerLaunch, LspInstallStatus, LspProvisioner, LspServerId, LspTransport, Unsubscribe } from '../types';
import { DemoLspHost } from '../web/demoLsp';
import { base64ToBytes, EventRouter, invoke, loadEvent, newId, toError } from './core';

interface MessagesPayload { id: string; messages: string[] }
interface BytesPayload { id: string; data: string }
interface ErrorPayload { id: string; message: string }
interface ExitPayload { id: string; code: number | null }

const messageRouter = new EventRouter<MessagesPayload>('lsp://message');
const stderrRouter = new EventRouter<BytesPayload>('lsp://stderr');
const errorRouter = new EventRouter<ErrorPayload>('lsp://error');
const exitRouter = new EventRouter<ExitPayload>('lsp://exit');

const live = new Set<NativeLspTransport>();

/**
 * JSON-RPC over the native host. Framing (`Content-Length`) is done in Rust; this class only moves whole
 * messages. Sends are serialised (one `lsp_send` in flight) so request order is preserved.
 */
class NativeLspTransport implements LspTransport {
  private id = '';
  private processId: number | undefined;
  private started = false;
  private stopped = false;
  private protocol: 'lsp' | 'dap' = 'lsp';
  private offs: Unsubscribe[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private readonly msgSubs = new Set<(json: string) => void>();
  private readonly logSubs = new Set<(line: string, stream: 'stderr' | 'info') => void>();
  private readonly exitSubs = new Set<(code: number | null) => void>();
  private readonly decoder = new TextDecoder('utf-8');
  private partialLine = '';

  async start(l: LanguageServerLaunch): Promise<void> {
    if (this.started) throw new Error('language server transport already started');
    this.started = true;
    this.protocol = l.serverId === 'debug-adapter' ? 'dap' : 'lsp';
    this.id = newId('l');
    const id = this.id;
    this.offs = await Promise.all([
      messageRouter.add(id, (p) => {
        for (const m of p.messages) for (const s of [...this.msgSubs]) s(m);
      }),
      stderrRouter.add(id, (p) => this.onStderr(this.decoder.decode(base64ToBytes(p.data), { stream: true }))),
      errorRouter.add(id, (p) => this.emitLog(`[host] ${p.message}`, 'info')),
      exitRouter.add(id, (p) => {
        this.flushPartial();
        this.cleanupRoutes();
        for (const s of [...this.exitSubs]) s(p.code);
      }),
    ]);
    live.add(this);
    try {
      const r = await invoke<{ id: string; pid: number }>('lsp_start', {
        id,
        launch: { serverId: l.serverId, command: l.command, args: l.args, cwd: l.cwd, env: l.env },
      });
      this.processId = r.pid;
    } catch (e) {
      this.cleanupRoutes();
      throw toError(e);
    }
  }

  send(json: string): void {
    if (!this.started || this.stopped) return;
    this.queue = this.queue.then(() => invoke<void>('lsp_send', { id: this.id, message: json })).catch((e) => this.emitLog(`[host] send failed: ${toError(e).message}`, 'info'));
  }

  /** Asks the host to send `$/cancelRequest` (the JSON-RPC layer normally does this through `send`). */
  cancel(requestId: number | string): void {
    if (!this.started || this.stopped) return;
    this.queue = this.queue.then(() => invoke<void>('lsp_cancel', { id: this.id, requestId })).catch(() => undefined);
  }

  onMessage(cb: (json: string) => void): Unsubscribe {
    this.msgSubs.add(cb);
    return () => void this.msgSubs.delete(cb);
  }

  onLog(cb: (line: string, stream: 'stderr' | 'info') => void): Unsubscribe {
    this.logSubs.add(cb);
    return () => void this.logSubs.delete(cb);
  }

  onExit(cb: (code: number | null) => void): Unsubscribe {
    this.exitSubs.add(cb);
    return () => void this.exitSubs.delete(cb);
  }

  pid(): number | undefined {
    return this.processId;
  }

  async stop(): Promise<void> {
    if (!this.started || this.stopped) return;
    this.stopped = true;
    this.exitSubs.clear(); // a deliberate stop is not a crash: the manager must not see an exit callback
    try {
      if (this.protocol === 'lsp') await Promise.race([this.queue, new Promise((r) => setTimeout(r, 1500))]); // DAP disconnect already timed out or completed
      if (this.protocol === 'lsp') await invoke<void>('lsp_shutdown', { id: this.id, graceMs: 3000 });
      // DAP disconnect is handled by the client; dispose below tree-kills without LSP messages.
    } catch (e) {
      this.emitLog(`[host] shutdown: ${toError(e).message}`, 'info');
    } finally {
      await invoke<void>('lsp_dispose', { id: this.id }).catch(() => undefined);
      this.flushPartial();
      this.cleanupRoutes();
      this.msgSubs.clear();
    }
  }

  private cleanupRoutes(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
    live.delete(this);
  }

  private emitLog(line: string, stream: 'stderr' | 'info'): void {
    for (const s of [...this.logSubs]) s(line, stream);
  }

  private onStderr(text: string): void {
    const parts = (this.partialLine + text).split(/\r?\n/);
    this.partialLine = parts.pop() ?? '';
    for (const line of parts) if (line) this.emitLog(line, 'stderr');
    if (this.partialLine.length > 16384) this.flushPartial(); // never accumulate an unbounded line
  }

  private flushPartial(): void {
    const tail = this.partialLine + this.decoder.decode();
    this.partialLine = '';
    if (tail) this.emitLog(tail, 'stderr');
  }
}

// ------------------------------------------------------------------------------------------
// Provisioning (data/tools/...)
// ------------------------------------------------------------------------------------------

type InstallListener = (s: LspInstallStatus) => void;

class NativeProvisioner implements LspProvisioner {
  status(serverId: LspServerId): Promise<LspInstallStatus> {
    return invoke<LspInstallStatus>('lsp_server_status', { serverId });
  }

  async install(serverId: LspServerId, o: { force?: boolean; dotnetPath?: string; signal?: AbortSignal; onProgress?: InstallListener } = {}): Promise<LspInstallStatus> {
    const { listen } = await loadEvent();
    let finish!: (s: LspInstallStatus) => void;
    const done = new Promise<LspInstallStatus>((resolve) => (finish = resolve));
    // Listen BEFORE starting so no event is lost; the listener is removed when the install ends.
    const unlisten = await listen<LspInstallStatus>('lsp://install', (e) => {
      const s = e.payload;
      if (s.serverId !== serverId) return;
      o.onProgress?.(s);
      if (s.state === 'ready' || s.state === 'failed' || s.state === 'cancelled') finish(s);
    });
    const onAbort = (): void => void invoke<void>('lsp_install_cancel', { serverId }).catch(() => undefined);
    o.signal?.addEventListener('abort', onAbort);
    try {
      const first = await invoke<LspInstallStatus>('lsp_install', { serverId, force: o.force ?? false, dotnetPath: o.dotnetPath });
      if (first.state === 'ready') return first;
      return await done;
    } finally {
      o.signal?.removeEventListener('abort', onAbort);
      unlisten();
    }
  }

  cancel(serverId: LspServerId): Promise<void> {
    return invoke<void>('lsp_install_cancel', { serverId });
  }
}

export class TauriLspHost implements LanguageServerHost {
  readonly provisioner: LspProvisioner = new NativeProvisioner();

  createTransport(kind: 'native' | 'demo'): LspTransport {
    return kind === 'demo' ? new DemoLspHost().createTransport('demo') : new NativeLspTransport();
  }

  async disposeAll(): Promise<void> {
    for (const t of [...live]) void t.stop();
    await invoke<void>('lsp_dispose_all').catch(() => undefined);
  }
}
