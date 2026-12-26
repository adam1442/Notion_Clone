import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CpuQueries } from '@/features/profiler/host/cpuQueries';
import { PROTOCOL_KEYS } from '@/features/profiler/host/protocol';

const golden = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/ProfilerHost.Tests/golden', name), 'utf8'));
const sameKeys = (value: object, keys: string[] | undefined): void => expect(Object.keys(value).sort()).toEqual([...(keys ?? [])].sort());
const REF = { sessionId: 's1', sessionsDir: 'C:/data/profiler', workspaceKey: 'ws' };

interface Call { type: string; params: any; signal: AbortSignal; resolve(v: unknown): void; reject(e: unknown): void }

function fakeClient() {
  const calls: Call[] = [];
  const listeners = new Map<string, (d: unknown) => void>();
  const client = {
    request: (type: string, params: unknown, o: { signal: AbortSignal }) => new Promise((resolve, reject) => {
      calls.push({ type, params, signal: o.signal, resolve, reject });
      o.signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelled'), { code: 'E_CANCELLED' })));
    }),
    on: (event: string, cb: (d: unknown) => void) => { listeners.set(event, cb); return () => void listeners.delete(event); },
  };
  return { calls, listeners, queries: new CpuQueries(client as never, REF) };
}

describe('CPU query golden files', () => {
  it('property names equal the TypeScript interfaces', () => {
    sameKeys(golden('query.request.json').params, PROTOCOL_KEYS.queryParams);
    const result = golden('query.response.json').result;
    sameKeys(result, PROTOCOL_KEYS.queryResult);
    sameKeys(result.summary, PROTOCOL_KEYS.cpuSummary);
    sameKeys(result.rows[0], PROTOCOL_KEYS.hotSpotRow);
    sameKeys(result.rows[0].method, PROTOCOL_KEYS.method);
    sameKeys(golden('cpu-view.calltree.json').rows[0], PROTOCOL_KEYS.callTreeRow);
    sameKeys(golden('cpu-view.flame.json').rows[0], PROTOCOL_KEYS.flameRow);
    sameKeys(golden('cpu-view.threads.json').rows[0], PROTOCOL_KEYS.threadRow);
    sameKeys(golden('cpu-view.lines.json').rows[0], PROTOCOL_KEYS.lineRow);
    sameKeys(golden('cpu-view.timeline.json').series[0], PROTOCOL_KEYS.series);
    sameKeys(golden('analyze.progress.event.json').data, PROTOCOL_KEYS.analyzeProgress);
    sameKeys(golden('symbols.resolve.request.json').params, PROTOCOL_KEYS.symbolsParams);
  });
});

describe('CpuQueries', () => {
  it('sends a complete request and shares identical ones in flight', async () => {
    const { calls, queries } = fakeClient();
    const a = queries.hotSpots({ limit: 50 });
    const b = queries.hotSpots({ limit: 50 });
    void queries.callTree(3);
    expect(calls).toHaveLength(2);
    sameKeys(calls[0]!.params, PROTOCOL_KEYS.queryParams);
    expect(calls[1]!.params).toMatchObject({ view: 'cpu.calltree', parentId: 3, samples: 'all' });
    calls[0]!.resolve({ rows: [1] });
    await expect(a).resolves.toEqual({ rows: [1] });
    await expect(b).resolves.toEqual({ rows: [1] });
    void queries.hotSpots({ limit: 50 });
    expect(calls).toHaveLength(3);
  });

  it('cancels requests of the old range and never delivers a stale page', async () => {
    const { calls, queries } = fakeClient();
    const old = queries.flame();
    const crossed = queries.threads();
    calls[1]!.resolve({ rows: [] }); // answered just before the selection changed
    queries.setFilter({ range: { fromMs: 0, toMs: 10 } });
    await expect(old).rejects.toMatchObject({ code: 'E_CANCELLED' });
    await expect(crossed).rejects.toMatchObject({ code: 'E_CANCELLED' });
    expect(calls[0]!.signal.aborted).toBe(true);
    void queries.flame();
    expect(calls[2]!.params.range).toEqual({ fromMs: 0, toMs: 10 });
    queries.setFilter({ range: { fromMs: 0, toMs: 10 } });
    expect(calls[2]!.signal.aborted).toBe(false);
  });

  it('reports analysis progress and unsubscribes afterwards', async () => {
    const { calls, listeners, queries } = fakeClient();
    const seen: string[] = [];
    const done = queries.analyze((p) => seen.push(p.phase));
    listeners.get('analyze.progress')!(golden('analyze.progress.event.json').data);
    calls[0]!.resolve(golden('analyze.start.response.json').result);
    await expect(done).resolves.toMatchObject({ state: 'analyzed' });
    expect(seen).toEqual(['readingSamples']);
    expect(listeners.size).toBe(0);
  });
});
