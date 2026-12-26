import { afterEach, describe, expect, it, vi } from 'vitest';
import { PreviewHostClient } from './hostClient';
import type { HostTransport } from './transport';

vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true }));

const MIN = 60_000;

function fake(): { factory: () => Promise<HostTransport>; kills: () => number } {
  let kills = 0;
  return {
    kills: () => kills,
    factory: async () => {
      let message: (j: string) => void = () => undefined;
      return {
        pid: 1,
        send: (json) => {
          const m = JSON.parse(json) as { id: number; type: string };
          const body = m.type === 'hello' ? { protocol: 2, version: '1', runtime: 'x', wpfVersion: '8', pid: 1 } : {};
          queueMicrotask(() => message(JSON.stringify({ id: m.id, type: m.type, ok: true, ...body })));
        },
        onMessage: (cb) => { message = cb; },
        onStderr: () => undefined,
        onExit: () => undefined,
        kill: async () => void kills++,
      };
    },
  };
}

describe('idle stop', () => {
  afterEach(() => vi.useRealTimers());

  it('stops a host that was started while no preview is visible, counting from the last request', async () => {
    vi.useFakeTimers();
    const host = fake();
    const client = new PreviewHostClient(host.factory);
    await client.ensureStarted(); // e.g. Settings ▸ Test host
    await vi.advanceTimersByTimeAsync(4 * MIN);
    await client.render({ xamlText: 'a' });
    await vi.advanceTimersByTimeAsync(4 * MIN);
    expect(client.running).toBe(true);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(client.running).toBe(false);
    expect(host.kills()).toBe(1);
  });

  it('never stops a visible host, and starts counting when it is hidden', async () => {
    vi.useFakeTimers();
    const host = fake();
    const client = new PreviewHostClient(host.factory);
    client.setVisible(true);
    await client.render({ xamlText: 'a' });
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(client.running).toBe(true);
    client.setVisible(false);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(client.running).toBe(false);
  });
});
