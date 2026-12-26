import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_IDLE_GRACE_MS, PreviewHostClient } from './hostClient';
import type { HostTransport } from './transport';

vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true }));

interface Msg { id: number; type: string; priority?: string }

function fake(sent: Msg[]): { factory: () => Promise<HostTransport>; answer(type: string): void } {
  let message: (j: string) => void = () => undefined;
  const answer = (type: string): void => {
    const m = sent.find((x) => x.type === type)!;
    const body = type === 'hello' ? { protocol: 2, version: '1', runtime: 'x', wpfVersion: '8', pid: 1, capabilities: ['listFonts'] } : { families: [] };
    message(JSON.stringify({ id: m.id, type, ok: true, ...body }));
  };
  return {
    answer,
    factory: async () => ({
      pid: 1,
      send: (json) => {
        const m = JSON.parse(json) as Msg;
        sent.push(m);
        if (m.type === 'hello') queueMicrotask(() => answer('hello'));
      },
      onMessage: (cb) => { message = cb; },
      onStderr: () => undefined,
      onExit: () => undefined,
      kill: async () => undefined,
    }),
  };
}

describe('font listing never delays the first render', () => {
  afterEach(() => vi.useRealTimers());
  const types = (sent: Msg[]): string[] => sent.map((m) => m.type);

  it('is sent, as background work, only after the first render answered', async () => {
    vi.useFakeTimers();
    const sent: Msg[] = [];
    const host = fake(sent);
    const client = new PreviewHostClient(host.factory);
    const render = client.render({ xamlText: 'a' });
    await client.ensureStarted();
    const fonts = client.listFonts(); // what fontProvider does on "ready"
    await vi.advanceTimersByTimeAsync(FONT_IDLE_GRACE_MS * 3);
    expect(types(sent)).toEqual(['hello', 'render']);
    host.answer('render');
    await render;
    await vi.advanceTimersByTimeAsync(0);
    expect(types(sent)).toEqual(['hello', 'render', 'listFonts']);
    expect(sent[2].priority).toBe('background');
    host.answer('listFonts');
    expect((await fonts)?.families).toEqual([]);
  });

  it('is sent after a grace period when the host is idle', async () => {
    vi.useFakeTimers();
    const sent: Msg[] = [];
    const host = fake(sent);
    const client = new PreviewHostClient(host.factory);
    await client.ensureStarted();
    const fonts = client.listFonts();
    await vi.advanceTimersByTimeAsync(FONT_IDLE_GRACE_MS - 1);
    expect(types(sent)).toEqual(['hello']);
    await vi.advanceTimersByTimeAsync(1);
    expect(types(sent)).toEqual(['hello', 'listFonts']);
    host.answer('listFonts');
    await fonts;
  });
});
