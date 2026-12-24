import type { CancellationToken, Disposable } from '../api/types';

/**
 * Versioned request/response/notification RPC with cancellation, timeouts and a result-size cap.
 * It only needs a `RpcTransport`, so it runs over a Worker, a MessagePort or an in-memory pair in unit tests.
 *
 * Wire format (plain structured-cloneable objects):
 *   { k: 'req', id, m, p }   request           { k: 'res', id, r }   success
 *   { k: 'err', id, e }      failure           { k: 'ntf', m, p }    notification
 *   { k: 'cancel', id }      cancel a request
 */
export const RPC_PROTOCOL_VERSION = 1;

export interface RpcTransport {
  send(message: unknown): void;
  /** Installs the (single) receiver. */
  onMessage(listener: (message: unknown) => void): void;
}

export class RpcError extends Error {
  constructor(message: string, readonly code: string = 'error') {
    super(message);
    this.name = 'RpcError';
  }
}
export class RpcTimeoutError extends RpcError {
  constructor(method: string, ms: number) {
    super(`"${method}" timed out after ${ms} ms`, 'timeout');
    this.name = 'RpcTimeoutError';
  }
}
export class RpcCancelledError extends RpcError {
  constructor(method: string) {
    super(`"${method}" was cancelled`, 'cancelled');
    this.name = 'RpcCancelledError';
  }
}
export class RpcDisposedError extends RpcError {
  constructor(reason: string) {
    super(reason, 'disposed');
    this.name = 'RpcDisposedError';
  }
}
export class RpcResultTooLargeError extends RpcError {
  constructor(method: string, limit: number) {
    super(`"${method}" returned more than ${limit} bytes`, 'too-large');
    this.name = 'RpcResultTooLargeError';
  }
}

/** A minimal cancellation source implementing the public `CancellationToken`. */
export class CancelSource {
  private cancelled = false;
  private readonly listeners = new Set<() => void>();

  readonly token: CancellationToken;

  constructor() {
    const source = this;
    this.token = {
      get isCancellationRequested(): boolean {
        return source.cancelled;
      },
      onCancellationRequested(listener: () => void): Disposable {
        if (source.cancelled) {
          listener();
          return { dispose() {} };
        }
        source.listeners.add(listener);
        return { dispose: () => void source.listeners.delete(listener) };
      },
    };
  }

  cancel(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    for (const l of Array.from(this.listeners)) {
      try {
        l();
      } catch {
        /* a throwing listener must not stop the others */
      }
    }
    this.listeners.clear();
  }

  get isCancelled(): boolean {
    return this.cancelled;
  }
}

interface Pending {
  method: string;
  resolve(value: unknown): void;
  reject(reason: unknown): void;
  timer: ReturnType<typeof setTimeout> | undefined;
  detach?: Disposable;
}

export interface RequestOptions {
  timeoutMs?: number;
  token?: CancellationToken;
}

type Handler = (params: unknown, token: CancellationToken) => unknown;

export class RpcPeer {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly handlers = new Map<string, Handler>();
  private readonly notifications = new Map<string, (params: unknown) => void>();
  private readonly inflight = new Map<number, CancelSource>();
  private disposed = false;

  constructor(private readonly transport: RpcTransport, private readonly opts: { maxResultBytes?: number; defaultTimeoutMs?: number } = {}) {
    transport.onMessage((m) => this.receive(m));
  }

  onRequest(method: string, handler: Handler): void {
    this.handlers.set(method, handler);
  }

  onNotification(method: string, handler: (params: unknown) => void): void {
    this.notifications.set(method, handler);
  }

  notify(method: string, params?: unknown): void {
    if (!this.disposed) this.transport.send({ k: 'ntf', m: method, p: params });
  }

  request<T = unknown>(method: string, params?: unknown, options: RequestOptions = {}): Promise<T> {
    if (this.disposed) return Promise.reject(new RpcDisposedError('connection closed'));
    if (options.token?.isCancellationRequested) return Promise.reject(new RpcCancelledError(method));
    const id = this.nextId++;
    const timeoutMs = options.timeoutMs ?? this.opts.defaultTimeoutMs;
    return new Promise<T>((resolve, reject) => {
      const entry: Pending = { method, resolve: resolve as (v: unknown) => void, reject, timer: undefined };
      if (timeoutMs !== undefined) {
        entry.timer = setTimeout(() => {
          this.settle(id);
          this.transport.send({ k: 'cancel', id }); // tell the peer to stop working
          reject(new RpcTimeoutError(method, timeoutMs));
        }, timeoutMs);
      }
      if (options.token) {
        entry.detach = options.token.onCancellationRequested(() => {
          if (!this.pending.has(id)) return;
          this.settle(id);
          this.transport.send({ k: 'cancel', id });
          reject(new RpcCancelledError(method));
        });
      }
      this.pending.set(id, entry);
      this.transport.send({ k: 'req', id, m: method, p: params });
    });
  }

  /** Rejects everything in flight and ignores further traffic. */
  dispose(reason = 'connection closed'): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of Array.from(this.pending.keys())) {
      const p = this.settle(id);
      p?.reject(new RpcDisposedError(reason));
    }
    for (const source of this.inflight.values()) source.cancel();
    this.inflight.clear();
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  private settle(id: number): Pending | undefined {
    const p = this.pending.get(id);
    if (!p) return undefined;
    this.pending.delete(id);
    if (p.timer !== undefined) clearTimeout(p.timer);
    p.detach?.dispose();
    return p;
  }

  private receive(raw: unknown): void {
    if (this.disposed || typeof raw !== 'object' || raw === null) return;
    const msg = raw as { k?: string; id?: number; m?: string; p?: unknown; r?: unknown; e?: { message?: string; code?: string } };
    switch (msg.k) {
      case 'req':
        if (typeof msg.id === 'number' && typeof msg.m === 'string') void this.handleRequest(msg.id, msg.m, msg.p);
        break;
      case 'res': {
        const p = typeof msg.id === 'number' ? this.settle(msg.id) : undefined;
        if (!p) return; // late answer for a timed-out / cancelled request: dropped
        const limit = this.opts.maxResultBytes;
        if (limit !== undefined && msg.r !== undefined && approximateSize(msg.r, limit) > limit) p.reject(new RpcResultTooLargeError(p.method, limit));
        else p.resolve(msg.r);
        break;
      }
      case 'err': {
        const p = typeof msg.id === 'number' ? this.settle(msg.id) : undefined;
        p?.reject(new RpcError(String(msg.e?.message ?? 'unknown error'), msg.e?.code ?? 'error'));
        break;
      }
      case 'ntf':
        if (typeof msg.m === 'string') this.notifications.get(msg.m)?.(msg.p);
        break;
      case 'cancel':
        if (typeof msg.id === 'number') this.inflight.get(msg.id)?.cancel();
        break;
    }
  }

  private async handleRequest(id: number, method: string, params: unknown): Promise<void> {
    const handler = this.handlers.get(method);
    if (!handler) {
      this.transport.send({ k: 'err', id, e: { message: `Unknown method "${method}"`, code: 'method-not-found' } });
      return;
    }
    const source = new CancelSource();
    this.inflight.set(id, source);
    try {
      const result = await handler(params, source.token);
      if (!this.disposed) this.transport.send({ k: 'res', id, r: result === undefined ? null : result });
    } catch (e) {
      if (!this.disposed) this.transport.send({ k: 'err', id, e: { message: e instanceof Error ? e.message : String(e), code: e instanceof RpcError ? e.code : 'error' } });
    } finally {
      this.inflight.delete(id);
    }
  }
}

/** Cheap upper-bound estimate that stops counting at `limit + 1`. */
export function approximateSize(value: unknown, limit: number): number {
  let total = 0;
  const stack: unknown[] = [value];
  while (stack.length && total <= limit) {
    const v = stack.pop();
    if (typeof v === 'string') total += v.length * 2;
    else if (typeof v === 'number') total += 8;
    else if (typeof v === 'boolean' || v === null || v === undefined) total += 4;
    else if (Array.isArray(v)) {
      total += 8;
      for (const item of v) stack.push(item);
    } else if (typeof v === 'object') {
      total += 8;
      for (const [k, item] of Object.entries(v as Record<string, unknown>)) {
        total += k.length * 2;
        stack.push(item);
      }
    }
  }
  return total;
}

/** In-memory transport pair for tests: messages are delivered asynchronously like a real port. */
export function createTransportPair(): [RpcTransport, RpcTransport] {
  let a: ((m: unknown) => void) | null = null;
  let b: ((m: unknown) => void) | null = null;
  const clone = <T>(m: T): T => structuredClone(m);
  return [
    { send: (m) => void queueMicrotask(() => b?.(clone(m))), onMessage: (l) => void (a = l) },
    { send: (m) => void queueMicrotask(() => a?.(clone(m))), onMessage: (l) => void (b = l) },
  ];
}
