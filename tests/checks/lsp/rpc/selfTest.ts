import { CancellationTokenSource } from '@/core/async';
import { delay } from '@/core/async';
import { ErrorCodes, JsonRpcConnection, RpcError, type RpcTransport } from '@/features/lsp/rpc/jsonrpc';

export interface SelfTestResult {
  name: string;
  ok: boolean;
  detail?: string;
}

function pair(): [RpcTransport, RpcTransport] {
  let a: ((j: string) => void) | null = null;
  let b: ((j: string) => void) | null = null;
  const ta: RpcTransport = { send: (j) => void queueMicrotask(() => b?.(j)), onMessage: (cb) => ((a = cb), () => void (a = null)) };
  const tb: RpcTransport = { send: (j) => void queueMicrotask(() => a?.(j)), onMessage: (cb) => ((b = cb), () => void (b = null)) };
  return [ta, tb];
}

/** Loopback checks of the JSON-RPC core (requests, errors, notifications, cancellation, timeout, concurrency). */
export async function runJsonRpcSelfTest(): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];
  const check = async (name: string, fn: () => Promise<string | void>): Promise<void> => {
    try {
      const detail = await fn();
      out.push({ name, ok: true, detail: detail ?? undefined });
    } catch (e) {
      out.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const [ta, tb] = pair();
  const client = new JsonRpcConnection(ta);
  const server = new JsonRpcConnection(tb);
  let sawCancel = false;
  const notes: unknown[] = [];
  server.onRequest<{ n: number }, number>('math/double', (p) => p.n * 2);
  server.onRequest<null, null>('null/result', () => null);
  server.onRequest<null, never>('boom', () => {
    throw new RpcError(-32010, 'kaboom', { x: 1 });
  });
  server.onRequest<null, string>('slow', async (_p, token) => {
    for (let i = 0; i < 50; i++) {
      await delay(10);
      if (token.isCancellationRequested) {
        sawCancel = true;
        throw new RpcError(ErrorCodes.RequestCancelled, 'cancelled');
      }
    }
    return 'finished';
  });
  server.onRequest<null, string>('never', () => new Promise<string>(() => undefined));
  server.onNotification<unknown>('note', (p) => void notes.push(p));

  await check('request/response', async () => {
    const r = await client.sendRequest<number>('math/double', { n: 21 });
    if (r !== 42) throw new Error(`got ${String(r)}`);
  });
  await check('null result is preserved', async () => {
    if ((await client.sendRequest('null/result', null)) !== null) throw new Error('not null');
  });
  await check('error propagation (code + data)', async () => {
    try {
      await client.sendRequest('boom', null);
      throw new Error('did not reject');
    } catch (e) {
      if (!(e instanceof RpcError) || e.code !== -32010 || (e.data as { x: number }).x !== 1) throw e;
    }
  });
  await check('unknown method → MethodNotFound', async () => {
    try {
      await client.sendRequest('nope', null);
      throw new Error('did not reject');
    } catch (e) {
      if (!(e instanceof RpcError) || e.code !== ErrorCodes.MethodNotFound) throw e;
    }
  });
  await check('notification delivery', async () => {
    client.sendNotification('note', { a: 'سلام 😀' });
    await delay(5);
    if (JSON.stringify(notes[0]) !== JSON.stringify({ a: 'سلام 😀' })) throw new Error('payload mismatch');
  });
  await check('cancellation ($/cancelRequest reaches handler)', async () => {
    const cts = new CancellationTokenSource();
    const p = client.sendRequest('slow', null, cts.token);
    await delay(25);
    cts.cancel();
    try {
      await p;
      throw new Error('did not reject');
    } catch (e) {
      if (!(e instanceof RpcError) || e.code !== ErrorCodes.RequestCancelled) throw e;
    }
    await delay(40);
    if (!sawCancel) throw new Error('server never saw the cancellation');
  });
  await check('timeout', async () => {
    try {
      await client.sendRequest('never', null, undefined, 30);
      throw new Error('did not reject');
    } catch (e) {
      if (!(e instanceof RpcError) || e.code !== ErrorCodes.Timeout) throw e;
    }
  });
  await check('50 concurrent requests keep their ids', async () => {
    const rs = await Promise.all(Array.from({ length: 50 }, (_, i) => client.sendRequest<number>('math/double', { n: i })));
    rs.forEach((r, i) => {
      if (r !== i * 2) throw new Error(`mismatch at ${i}`);
    });
  });
  await check('dispose rejects pending', async () => {
    const [x, y] = pair();
    const c = new JsonRpcConnection(x);
    new JsonRpcConnection(y).onRequest('never', () => new Promise(() => undefined));
    const p = c.sendRequest('never', null);
    c.dispose();
    try {
      await p;
      throw new Error('did not reject');
    } catch (e) {
      if (!(e instanceof RpcError)) throw e;
    }
  });
  client.dispose();
  server.dispose();
  return out;
}
