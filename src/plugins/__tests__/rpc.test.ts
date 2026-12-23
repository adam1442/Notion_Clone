import { describe, expect, it, vi } from 'vitest';
import { approximateSize, CancelSource, createTransportPair, RpcCancelledError, RpcDisposedError, RpcError, RpcPeer, RpcResultTooLargeError, RpcTimeoutError } from '../sandbox/rpc';
import { tick } from './helpers';

const pair = (opts?: ConstructorParameters<typeof RpcPeer>[1]) => {
  const [a, b] = createTransportPair();
  return { client: new RpcPeer(a, opts), server: new RpcPeer(b) };
};

describe('RpcPeer', () => {
  it('answers requests', async () => {
    const { client, server } = pair();
    server.onRequest('add', (p) => (p as { a: number; b: number }).a + (p as { a: number; b: number }).b);
    expect(await client.request('add', { a: 2, b: 3 })).toBe(5);
  });
  it('supports async handlers and undefined results', async () => {
    const { client, server } = pair();
    server.onRequest('later', async () => {
      await tick(5);
    });
    expect(await client.request('later')).toBeNull();
  });
  it('works in both directions', async () => {
    const [a, b] = createTransportPair();
    const p1 = new RpcPeer(a);
    const p2 = new RpcPeer(b);
    p1.onRequest('who', () => 'one');
    p2.onRequest('who', () => 'two');
    expect(await Promise.all([p1.request('who'), p2.request('who')])).toEqual(['two', 'one']);
  });
  it('propagates handler errors as RpcError', async () => {
    const { client, server } = pair();
    server.onRequest('boom', () => {
      throw new Error('kaboom');
    });
    await expect(client.request('boom')).rejects.toMatchObject({ name: 'RpcError', message: 'kaboom' });
  });
  it('rejects unknown methods', async () => {
    const { client } = pair();
    await expect(client.request('nope')).rejects.toMatchObject({ code: 'method-not-found' });
  });
  it('delivers notifications without a response', async () => {
    const { client, server } = pair();
    const seen = vi.fn();
    server.onNotification('ping', seen);
    client.notify('ping', { n: 1 });
    await tick();
    expect(seen).toHaveBeenCalledWith({ n: 1 });
  });
  it('times out and tells the peer to cancel', async () => {
    const { client, server } = pair();
    let cancelled = false;
    server.onRequest('slow', (_p, token) => new Promise((resolve) => {
      token.onCancellationRequested(() => {
        cancelled = true;
        resolve(null);
      });
    }));
    await expect(client.request('slow', undefined, { timeoutMs: 20 })).rejects.toBeInstanceOf(RpcTimeoutError);
    await tick(5);
    expect(cancelled).toBe(true);
    expect(client.pendingCount).toBe(0);
  });
  it('cancels from the caller side with a token', async () => {
    const { client, server } = pair();
    let serverSawCancel = false;
    server.onRequest('slow', (_p, token) => new Promise((resolve) => token.onCancellationRequested(() => ((serverSawCancel = true), resolve(1)))));
    const source = new CancelSource();
    const promise = client.request('slow', undefined, { token: source.token });
    setTimeout(() => source.cancel(), 5);
    await expect(promise).rejects.toBeInstanceOf(RpcCancelledError);
    await tick(5);
    expect(serverSawCancel).toBe(true);
  });
  it('rejects immediately when the token is already cancelled', async () => {
    const { client } = pair();
    const source = new CancelSource();
    source.cancel();
    await expect(client.request('x', undefined, { token: source.token })).rejects.toBeInstanceOf(RpcCancelledError);
  });
  it('drops a late answer after a timeout', async () => {
    const { client, server } = pair();
    server.onRequest('late', async () => {
      await tick(40);
      return 'too late';
    });
    await expect(client.request('late', undefined, { timeoutMs: 10 })).rejects.toBeInstanceOf(RpcTimeoutError);
    await tick(60); // must not throw an unhandled rejection or resolve anything
    expect(client.pendingCount).toBe(0);
  });
  it('enforces the result size cap', async () => {
    const { client, server } = pair({ maxResultBytes: 1000 });
    server.onRequest('big', () => 'x'.repeat(5000));
    server.onRequest('small', () => 'x'.repeat(10));
    await expect(client.request('big')).rejects.toBeInstanceOf(RpcResultTooLargeError);
    expect(await client.request('small')).toBe('xxxxxxxxxx');
  });
  it('rejects everything in flight when disposed and refuses new requests', async () => {
    const { client, server } = pair();
    server.onRequest('never', () => new Promise(() => undefined));
    const p = client.request('never');
    client.dispose('worker killed');
    await expect(p).rejects.toBeInstanceOf(RpcDisposedError);
    await expect(client.request('x')).rejects.toBeInstanceOf(RpcDisposedError);
  });
  it('ignores malformed messages', async () => {
    const [a, b] = createTransportPair();
    const peer = new RpcPeer(a);
    peer.onRequest('ok', () => 1);
    b.send(null);
    b.send('string');
    b.send({ k: 'req' });
    b.send({ k: 'res', id: 999, r: 1 });
    await tick();
    expect(peer.pendingCount).toBe(0);
  });
  it('uses the default timeout', async () => {
    const { client, server } = pair({ defaultTimeoutMs: 15 });
    server.onRequest('slow', () => new Promise(() => undefined));
    await expect(client.request('slow')).rejects.toBeInstanceOf(RpcTimeoutError);
  });
  it('RpcError exposes a code', () => expect(new RpcError('x', 'c').code).toBe('c'));
  it('approximateSize stops early for huge values', () => {
    expect(approximateSize('x'.repeat(10_000_000), 100)).toBeGreaterThan(100);
    expect(approximateSize({ a: [1, 2, 3] }, 1000)).toBeLessThan(100);
  });
  it('CancelSource notifies listeners once and survives throwing listeners', () => {
    const s = new CancelSource();
    const ok = vi.fn();
    s.token.onCancellationRequested(() => {
      throw new Error('x');
    });
    s.token.onCancellationRequested(ok);
    s.cancel();
    s.cancel();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(s.token.isCancellationRequested).toBe(true);
  });
});
