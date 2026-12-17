import { CancellationTokenSource, type CancellationToken } from '@/core/async';
import { Emitter } from '@/core/events';
import type { Unsubscribe } from '@/platform/types';

export const ErrorCodes = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  Timeout: -32001,
  RequestCancelled: -32800,
  ContentModified: -32801,
  ServerCancelled: -32802,
} as const;

export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = 'RpcError';
  }
}

/** True for errors that mean "result is stale/cancelled, treat as empty" rather than a real failure. */
export function isCancellation(e: unknown): boolean {
  return e instanceof RpcError && (e.code === ErrorCodes.RequestCancelled || e.code === ErrorCodes.ContentModified || e.code === ErrorCodes.ServerCancelled);
}

export interface RpcTransport {
  send(json: string): void;
  onMessage(cb: (json: string) => void): Unsubscribe;
}

export interface TrafficEntry {
  t: number;
  dir: 'out' | 'in';
  kind: 'request' | 'response' | 'notification' | 'error';
  method?: string;
  id?: number | string;
  json: string;
}
export interface LatencySample {
  method: string;
  ms: number;
  ok: boolean;
}

type AnyHandler = (params: unknown, token: CancellationToken) => unknown;
interface Pending {
  method: string;
  start: number;
  resolve(v: unknown): void;
  reject(e: unknown): void;
  timer?: ReturnType<typeof setTimeout>;
  off?: Unsubscribe;
}
interface Message {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * `params` is optional in JSON-RPC/LSP, but `"params": null` is not valid: Roslyn's StreamJsonRpc (System.Text.Json) throws
 * "Unexpected value kind: Null" for it and the whole language server process dies (seen on `shutdown`/`exit`). Omit it instead.
 */
const paramsField = (params: unknown): { params?: unknown } => (params === undefined || params === null ? {} : { params });

/** Minimal JSON-RPC 2.0 peer (requests, notifications, cancellation, timeouts). One message per transport call. */
export class JsonRpcConnection {
  readonly onTraffic = new Emitter<TrafficEntry>();
  readonly onLatency = new Emitter<LatencySample>();
  readonly onUnhandledNotification = new Emitter<{ method: string; params: unknown }>();
  /** Traffic events carry the full JSON — only emitted while enabled (dev tools). */
  traceTraffic = false;
  defaultTimeoutMs = 60_000;

  private nextId = 1;
  private readonly pending = new Map<number | string, Pending>();
  private readonly incoming = new Map<number | string, CancellationTokenSource>();
  private readonly requestHandlers = new Map<string, AnyHandler>();
  private readonly notificationHandlers = new Map<string, (params: unknown) => void>();
  private readonly off: Unsubscribe;
  private disposed = false;

  constructor(private readonly transport: RpcTransport) {
    this.off = transport.onMessage((json) => this.receive(json));
    this.onNotification('$/cancelRequest', (p) => {
      const id = (p as { id?: number | string } | null)?.id;
      if (id !== undefined) this.incoming.get(id)?.cancel();
    });
  }

  onRequest<P, R>(method: string, handler: (params: P, token: CancellationToken) => R | Promise<R>): void {
    this.requestHandlers.set(method, handler as AnyHandler);
  }
  onNotification<P>(method: string, handler: (params: P) => void): void {
    this.notificationHandlers.set(method, handler as (params: unknown) => void);
  }

  sendRequest<R>(method: string, params: unknown, token?: CancellationToken, timeoutMs = this.defaultTimeoutMs): Promise<R> {
    if (this.disposed) return Promise.reject(new RpcError(ErrorCodes.InternalError, 'Connection is disposed'));
    if (token?.isCancellationRequested) return Promise.reject(new RpcError(ErrorCodes.RequestCancelled, 'Cancelled'));
    const id = this.nextId++;
    return new Promise<R>((resolve, reject) => {
      const p: Pending = { method, start: performance.now(), resolve: resolve as (v: unknown) => void, reject };
      const cancel = (code: number, message: string): void => {
        if (!this.pending.delete(id)) return;
        this.cleanup(p);
        this.write({ jsonrpc: '2.0', method: '$/cancelRequest', params: { id } }, 'notification');
        this.onLatency.fire({ method, ms: performance.now() - p.start, ok: false });
        reject(new RpcError(code, message));
      };
      if (token) p.off = token.onCancellationRequested(() => cancel(ErrorCodes.RequestCancelled, 'Cancelled'));
      if (timeoutMs > 0) p.timer = setTimeout(() => cancel(ErrorCodes.Timeout, `Request ${method} timed out after ${timeoutMs} ms`), timeoutMs);
      this.pending.set(id, p);
      this.write({ jsonrpc: '2.0', id, method, ...paramsField(params) }, 'request');
    });
  }

  sendNotification(method: string, params?: unknown): void {
    if (this.disposed) return;
    this.write({ jsonrpc: '2.0', method, ...paramsField(params) }, 'notification');
  }

  dispose(reason = 'Connection closed'): void {
    if (this.disposed) return;
    this.disposed = true;
    this.off();
    for (const [id, p] of Array.from(this.pending)) {
      this.pending.delete(id);
      this.cleanup(p);
      p.reject(new RpcError(ErrorCodes.InternalError, reason));
    }
    this.incoming.forEach((c) => c.cancel());
    this.incoming.clear();
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  private cleanup(p: Pending): void {
    if (p.timer) clearTimeout(p.timer);
    p.off?.();
  }

  private write(msg: Message, kind: TrafficEntry['kind']): void {
    const json = JSON.stringify(msg);
    if (this.traceTraffic) this.onTraffic.fire({ t: Date.now(), dir: 'out', kind, method: msg.method, id: msg.id ?? undefined, json });
    this.transport.send(json);
  }

  private receive(json: string): void {
    let msg: Message | Message[];
    try {
      msg = JSON.parse(json) as Message | Message[];
    } catch {
      this.onTraffic.fire({ t: Date.now(), dir: 'in', kind: 'error', json: `unparseable: ${json.slice(0, 200)}` });
      return;
    }
    for (const m of Array.isArray(msg) ? msg : [msg]) this.dispatch(m, json);
  }

  private dispatch(m: Message, raw: string): void {
    const hasId = m.id !== undefined && m.id !== null;
    const kind: TrafficEntry['kind'] = m.method ? (hasId ? 'request' : 'notification') : 'response';
    if (this.traceTraffic) this.onTraffic.fire({ t: Date.now(), dir: 'in', kind, method: m.method, id: m.id ?? undefined, json: raw });
    if (m.method) {
      if (hasId) this.handleRequest(m.id as number | string, m.method, m.params);
      else this.handleNotification(m.method, m.params);
    } else if (hasId) this.handleResponse(m);
  }

  private handleResponse(m: Message): void {
    const p = this.pending.get(m.id as number | string);
    if (!p) return;
    this.pending.delete(m.id as number | string);
    this.cleanup(p);
    this.onLatency.fire({ method: p.method, ms: performance.now() - p.start, ok: !m.error });
    if (m.error) p.reject(new RpcError(m.error.code, m.error.message, m.error.data));
    else p.resolve(m.result ?? null);
  }

  private handleNotification(method: string, params: unknown): void {
    const h = this.notificationHandlers.get(method);
    if (!h) {
      if (!method.startsWith('$/')) this.onUnhandledNotification.fire({ method, params });
      return;
    }
    try {
      h(params);
    } catch (err) {
      this.onTraffic.fire({ t: Date.now(), dir: 'in', kind: 'error', method, json: `handler threw: ${String(err)}` });
    }
  }

  private handleRequest(id: number | string, method: string, params: unknown): void {
    const h = this.requestHandlers.get(method);
    if (!h) {
      this.write({ jsonrpc: '2.0', id, error: { code: ErrorCodes.MethodNotFound, message: `Method not found: ${method}` } }, 'response');
      return;
    }
    const cts = new CancellationTokenSource();
    this.incoming.set(id, cts);
    Promise.resolve()
      .then(() => h(params, cts.token))
      .then(
        (result) => this.write({ jsonrpc: '2.0', id, result: result === undefined ? null : result }, 'response'),
        (err: unknown) => {
          const e = err instanceof RpcError ? err : new RpcError(cts.token.isCancellationRequested ? ErrorCodes.RequestCancelled : ErrorCodes.InternalError, err instanceof Error ? err.message : String(err));
          this.write({ jsonrpc: '2.0', id, error: { code: e.code, message: e.message, data: e.data } }, 'response');
        },
      )
      .finally(() => this.incoming.delete(id));
  }
}
