import type { LspTransport } from '@/platform/types';

export interface DapMessage { seq: number; type: 'request' | 'response' | 'event'; command?: string; event?: string; request_seq?: number; success?: boolean; message?: string; body?: unknown; arguments?: unknown }
export type DapCapabilities = Record<string, unknown>;
export class DapError extends Error {
  constructor(message: string, readonly command: string, readonly body?: unknown) { super(message); this.name = 'DapError'; }
}
type Pending = { command: string; resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout>; abort?: () => void };
type Listener = (body: unknown) => void;

/** DAP message correlation over an already-framed transport. One instance per adapter process. */
export class DapClient {
  private seq = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Map<string, Set<Listener>>();
  private offs: (() => void)[];
  private disposed = false;
  capabilities: DapCapabilities = {};
  initialized = false;
  /** Default request timeouts (ms); set from debugger settings. */
  timeouts = { request: 15000, launch: 60000 };
  constructor(private readonly transport: LspTransport, private readonly trace?: (direction: 'send' | 'receive' | 'error', text: string) => void) {
    this.offs = [transport.onMessage((text) => this.receive(text)), transport.onExit((code) => this.failAll(new Error(`Debug adapter exited (${code ?? 'unknown'})`)))];
  }
  on(event: string, listener: Listener): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, set = new Set());
    set.add(listener);
    return () => { set?.delete(listener); if (!set?.size) this.listeners.delete(event); };
  }
  request<T = unknown>(command: string, args: Record<string, unknown> = {}, options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
    if (this.disposed) return Promise.reject(new DapError('Debug client is closed', command));
    if (options.signal?.aborted) return Promise.reject(new DapError('Request cancelled', command));
    const seq = this.seq++;
    return new Promise<T>((resolve, reject) => {
      const finish = (error: Error): void => { const p = this.pending.get(seq); if (!p) return; this.remove(seq); reject(error); };
      const timer = setTimeout(() => finish(new DapError(`${command} timed out`, command)), options.timeoutMs ?? (command === 'launch' || command === 'attach' ? this.timeouts.launch : this.timeouts.request));
      const abort = (): void => {
        if (this.capabilities.supportsCancelRequest === true && !this.disposed) this.send({ seq: this.seq++, type: 'request', command: 'cancel', arguments: { requestId: seq } });
        finish(new DapError(`${command} cancelled`, command));
      };
      this.pending.set(seq, { command, resolve: (value) => resolve(value as T), reject, timer, abort: () => options.signal?.removeEventListener('abort', abort) });
      options.signal?.addEventListener('abort', abort, { once: true });
      try { this.send({ seq, type: 'request', command, arguments: args }); } catch (e) { finish(e instanceof Error ? e : new Error(String(e))); }
    });
  }
  async initialize(): Promise<DapCapabilities> {
    this.capabilities = await this.request<DapCapabilities>('initialize', { clientID: 'kekenik', clientName: 'Kekenik Code', adapterID: 'coreclr', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsVariableType: true, supportsVariablePaging: false, supportsRunInTerminalRequest: false });
    return this.capabilities;
  }
  private send(message: DapMessage): void { const text = JSON.stringify(message); this.trace?.('send', text); this.transport.send(text); }
  private remove(seq: number): Pending | undefined { const p = this.pending.get(seq); if (p) { clearTimeout(p.timer); p.abort?.(); this.pending.delete(seq); } return p; }
  private receive(text: string): void {
    this.trace?.('receive', text);
    let m: DapMessage;
    try { m = JSON.parse(text) as DapMessage; } catch { this.trace?.('error', 'Invalid JSON from debug adapter'); return; }
    if (m.type === 'response' && typeof m.request_seq === 'number') {
      const p = this.remove(m.request_seq); if (!p) return;
      if (m.success) p.resolve(m.body ?? {}); else p.reject(new DapError(m.message || `${p.command} failed`, p.command, m.body));
    } else if (m.type === 'event' && m.event) {
      if (m.event === 'initialized') this.initialized = true;
      if (m.event === 'capabilities' && m.body && typeof m.body === 'object') {
        const c = (m.body as { capabilities?: DapCapabilities }).capabilities;
        if (c) this.capabilities = { ...this.capabilities, ...c };
      }
      for (const cb of [...(this.listeners.get(m.event) ?? [])]) { try { cb(m.body); } catch (e) { this.trace?.('error', String(e)); } }
    } else if (m.type === 'request' && m.command && typeof m.seq === 'number') {
      this.send({ seq: this.seq++, type: 'response', request_seq: m.seq, command: m.command, success: false, message: `Reverse request ${m.command} is not supported` });
    }
  }
  private failAll(error: Error): void { for (const id of [...this.pending.keys()]) this.remove(id)?.reject(error); }
  dispose(): void { if (this.disposed) return; this.disposed = true; this.failAll(new Error('Debug client disposed')); this.offs.forEach((off) => off()); this.listeners.clear(); }
}
