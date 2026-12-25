import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROTOCOL_KEYS } from '@/features/profiler/host/protocol';
import { RuntimeQueries } from '@/features/profiler/host/runtimeQueries';

const golden = (view: string): any =>
  JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/ProfilerHost.Tests/golden', `runtime-view.${view}.json`), 'utf8'));
const sameKeys = (object: object, keys: readonly string[]) => expect(Object.keys(object).sort()).toEqual([...keys].sort());

describe('runtime view golden files', () => {
  it.each([
    ['gc.events', 'gcEvent', 'gcInfo'],
    ['alloc.types', 'allocTypeRow', 'allocInfo'],
    ['alloc.callsites', 'allocSiteRow', 'allocInfo'],
    ['alloc.large', 'largeAllocRow', 'allocInfo'],
    ['exceptions.group', 'exceptionGroupRow', 'exceptionInfo'],
    ['exceptions.list', 'exceptionRow', 'exceptionInfo'],
    ['locks.list', 'lockRow', 'lockInfo'],
    ['threads.list', 'threadListRow', 'poolInfo'],
    ['startup.summary', 'jitRow', 'startupInfo'],
    ['counters.list', 'counterRow', null],
    ['ui.freezes', 'freezeRow', 'freezeInfo'],
    ['timeline.markers', 'markerRow', null],
  ] as const)('%s matches the TypeScript types', (view, row, info) => {
    const result = golden(view);
    expect(result.view).toBe(view);
    sameKeys(result.rows[0], PROTOCOL_KEYS[row]);
    if (info) sameKeys(result.info, PROTOCOL_KEYS[info]);
    if (view === 'threads.list') sameKeys(result.info.starvation, PROTOCOL_KEYS.starvation);
  });

  it('aligns every timeline series on one time grid', () => {
    const { series } = golden('timeline.series');
    expect(series.map((s: { id: string }) => s.id)).toContain('gcHeap');
    for (const s of series) {
      expect(s.t).toEqual(series[0].t);
      expect(s.v).toHaveLength(s.t.length);
    }
  });
});

function fakeClient() {
  const calls: { params: any; signal?: AbortSignal; resolve: (r: unknown) => void }[] = [];
  const client = {
    request: (_type: string, params: unknown, options?: { signal?: AbortSignal }) =>
      new Promise((resolve) => calls.push({ params, signal: options?.signal, resolve })),
  };
  const queries = new RuntimeQueries(client as never, { sessionId: 's', sessionsDir: 'C:/d', workspaceKey: 'ws' });
  return { calls, queries };
}

describe('RuntimeQueries', () => {
  it('sends a complete request per view and shares identical ones in flight', async () => {
    const { calls, queries } = fakeClient();
    const a = queries.uiFreezes({ thresholdMs: 250 });
    expect(queries.uiFreezes({ thresholdMs: 250 })).toBe(a);
    void queries.gcEvents({ sortByPause: true, limit: 20 });
    void queries.counterSeries(['working-set', 'cpu-usage'], 300);
    expect(calls.map((c) => c.params.view)).toEqual(['ui.freezes', 'gc.events', 'counters.series']);
    for (const call of calls) sameKeys(call.params, PROTOCOL_KEYS.queryParams);
    expect(calls[0]!.params.thresholdMs).toBe(250);
    expect(calls[1]!.params.sort).toEqual({ key: 'pause', desc: true });
    expect(calls[2]!.params).toMatchObject({ filter: 'working-set,cpu-usage', points: 300 });
    calls[0]!.resolve({ rows: [1] });
    await expect(a).resolves.toEqual({ rows: [1] });
  });

  it('cancels requests of the old range and never delivers a stale answer', async () => {
    const { calls, queries } = fakeClient();
    const old = queries.timeline();
    queries.setFilter({ range: { fromMs: 1, toMs: 2 } });
    expect(calls[0]!.signal?.aborted).toBe(true);
    calls[0]!.resolve({ rows: [] });
    await expect(old).rejects.toMatchObject({ code: 'E_CANCELLED' });
    void queries.timeline();
    expect(calls[1]!.params.range).toEqual({ fromMs: 1, toMs: 2 });
  });
});
