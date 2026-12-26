import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { LeakQueries } from '@/features/profiler/host/leakQueries';
import { LEAK_KEYS, type HeapFindingsResult, type HeapLeakResult, type HeapPathsResult } from '@/features/profiler/host/protocol';
import { candidateDisplay, findingDisplay, pathDisplay } from '@/features/profiler/insights/retentionFormat';

const golden = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, `../../tools/ProfilerHost.Tests/golden/heap-leak.${name}.json`), 'utf8'));
const sameKeys = (value: object, keys: string[]) => expect(Object.keys(value).sort()).toEqual([...keys].sort());

describe('leak protocol golden files (written by LeakGoldenTests)', () => {
  it('match the TypeScript shapes', () => {
    const paths: HeapPathsResult = golden('paths');
    sameKeys(paths, LEAK_KEYS.paths);
    sameKeys(paths.groups[0], LEAK_KEYS.group);
    sameKeys(paths.groups[0].hops[0], LEAK_KEYS.hop);
    sameKeys(golden('dominators'), LEAK_KEYS.dominators);
    sameKeys(golden('dominators').rows[0], LEAK_KEYS.dominatorRow);
    sameKeys(golden('top').rows[0], LEAK_KEYS.dominatorRow);
    sameKeys(golden('retained').rows[0], LEAK_KEYS.retainedRow);
    sameKeys(golden('candidates'), LEAK_KEYS.leak);
    sameKeys(golden('candidates').rows[0], LEAK_KEYS.candidate);
    sameKeys(golden('findings'), LEAK_KEYS.findings);
    sameKeys(golden('findings').findings[0], LEAK_KEYS.finding);
    sameKeys(golden('findings').findings[0].evidence[0], LEAK_KEYS.evidence);
  });
});

describe('retention display models', () => {
  const group = (golden('paths') as HeapPathsResult).groups[0];

  it('numbers the friendly steps and keeps the full chain for the advanced view', () => {
    const d = pathDisplay(group);
    expect(d.count).toBe('30 objects are held this way');
    expect(d.steps).toEqual([
      { number: 1, text: 'Held by the static event `Publisher.Changed`' },
      { number: 2, text: 'which calls a method on `Subscriber`' },
    ]);
    expect(d.hops.map((h) => h.link)).toEqual([null, '._invocationList', '[0]', '._target']);
    expect(d.hops[3]).toMatchObject({ type: 'App.Subscriber', size: '24 B of its own', keeps: 'Keeps 304 B alive' });
    expect(d.freed).toBe('If this object were released, about 304 B would be freed');
    expect(d.notes).toEqual([]);
  });

  it('says when a path is conservative, shortened or without retained sizes', () => {
    const hops = group.hops.map((h) => ({ ...h, retainedBytes: null, repeat: 1500 }));
    const d = pathDisplay({ ...group, count: 1, mayBeConservative: true, truncated: true, hops });
    expect(d.count).toBe('1 object is held this way');
    expect(d.freed).toBeNull();
    expect(d.hops[0].repeat).toBe('repeated 1 500 times');
    expect(d.notes).toHaveLength(2);
  });

  it('labels findings and candidates as Suspected', () => {
    const finding = findingDisplay((golden('findings') as HeapFindingsResult).findings[0]);
    expect(finding.badge).toBe('Suspected · medium confidence');
    expect(finding.evidence[0].summary).toBe('30 × App.Subscriber · 720 B · Keeps 8.9 KB alive');
    const candidate = candidateDisplay((golden('candidates') as HeapLeakResult).rows[0]);
    expect(candidate.badge).toMatch(/^Suspected · /);
    expect(candidate.growth).toBe('10 → 20 → 30 objects (+5.5 KB)');
    expect(candidate.path?.steps.length).toBe(3);
  });
});

describe('LeakQueries', () => {
  function fake() {
    const listeners = new Set<(d: unknown) => void>();
    const request = vi.fn(async (type: string, _params?: unknown, _options?: unknown) => {
      listeners.forEach((l) => l({ requestId: 1, phase: 'dominators', percent: 40 }));
      if (type === 'heap.paths') throw new Error('boom');
      return {};
    });
    const on = (_event: string, cb: (d: unknown) => void) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    };
    const client = { request, on } as unknown as ConstructorParameters<typeof LeakQueries>[0];
    return { queries: new LeakQueries(client, { sessionsDir: 'C:/data', workspaceKey: 'ws' }), request, listeners };
  }

  it('sends the workspace with every request, forwards progress and unsubscribes even on failure', async () => {
    const { queries, request, listeners } = fake();
    const onProgress = vi.fn();
    const signal = new AbortController().signal;
    await queries.candidates(['a', 'b'], { minGrowthCount: 5 }, { onProgress, signal });
    expect(request).toHaveBeenLastCalledWith('heap.leakCandidates',
      { sessionsDir: 'C:/data', workspaceKey: 'ws', minGrowthCount: 5, ids: ['a', 'b'] }, expect.objectContaining({ signal }));
    expect(onProgress).toHaveBeenCalledWith({ requestId: 1, phase: 'dominators', percent: 40 });
    await expect(queries.paths('s', { typeId: 3 }, { onProgress })).rejects.toThrow('boom');
    expect(listeners.size).toBe(0);
  });

  it('maps every wrapper to its request type', async () => {
    const { queries, request } = fake();
    await queries.dominators('s', { parent: 4 });
    await queries.retainedByType('s');
    await queries.topRetained('s', { limit: 3 });
    await queries.findings('s', 'older');
    expect(request.mock.calls.map((c) => c[0])).toEqual(['heap.dominators', 'heap.retainedByType', 'heap.topRetained', 'heap.findings']);
    expect(request.mock.calls[3][1]).toMatchObject({ snapshotId: 's', a: 'older' });
  });
});
