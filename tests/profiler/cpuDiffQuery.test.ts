import { describe, expect, it } from 'vitest';
import { CpuQueries } from '@/features/profiler/host/cpuQueries';

const REF = { sessionId: 'now', sessionsDir: 'C:/data/profiler', workspaceKey: 'ws' };

function fake() {
  const calls: { type: string; params: any; signal: AbortSignal; reject(e: unknown): void; resolve(v: unknown): void }[] = [];
  const client = {
    request: (type: string, params: unknown, o: { signal: AbortSignal }) => new Promise((resolve, reject) => {
      calls.push({ type, params, signal: o.signal, resolve, reject });
      o.signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelled'), { code: 'E_CANCELLED' })));
    }),
    on: () => () => undefined,
  };
  return { calls, queries: new CpuQueries(client as never, REF) };
}

describe('cpu.diff query', () => {
  it('sends the open recording as "now" and the picked one as the baseline, with the shared filter', async () => {
    const { calls, queries } = fake();
    queries.setFilter({ range: { fromMs: 0, toMs: 500 }, samples: 'running' });
    const p = queries.diff('before', { offset: 100, limit: 100, filter: 'render' });
    expect(calls[0]!.type).toBe('query');
    expect(calls[0]!.params).toMatchObject({ view: 'cpu.diff', sessionId: 'now', compareSessionId: 'before', offset: 100, limit: 100, filter: 'render', samples: 'running', range: { fromMs: 0, toMs: 500 } });
    calls[0]!.resolve({ rows: [], total: 0, info: { baselineSessionId: 'before' } });
    expect((await p).info.baselineSessionId).toBe('before');
  });

  it('shares identical requests and drops them when the filter changes', async () => {
    const { calls, queries } = fake();
    const a = queries.diff('before');
    queries.diff("before").catch(() => undefined);
    expect(calls).toHaveLength(1);
    queries.setFilter({ threads: [7] });
    await expect(a).rejects.toMatchObject({ code: 'E_CANCELLED' });
    void queries.diff('before').catch(() => undefined);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.params.threads).toEqual([7]);
  });

  it('other queries never carry a baseline', () => {
    const { calls, queries } = fake();
    void queries.hotSpots({ limit: 5 }).catch(() => undefined);
    expect(calls[0]!.params.compareSessionId).toBeNull();
  });
});
