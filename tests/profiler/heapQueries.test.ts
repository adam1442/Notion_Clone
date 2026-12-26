import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { HeapQueries } from '@/features/profiler/host/heapQueries';
import { PROTOCOL_KEYS, type HeapDiffRow } from '@/features/profiler/host/protocol';
import { diffHeadline, diffHeadlines, formatBytes } from '@/features/profiler/insights/heapHeadlines';

const golden = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, `../../tools/ProfilerHost.Tests/golden/heap-view.${name}.json`), 'utf8'));
const sameKeys = (value: object, keys: string[]) => expect(Object.keys(value).sort()).toEqual([...keys].sort());

describe('heap protocol golden files (written by HeapGoldenTests)', () => {
  it('match the TypeScript shapes', () => {
    sameKeys(golden('snapshot').snapshot, PROTOCOL_KEYS.snapshotInfo);
    sameKeys(golden('summary'), PROTOCOL_KEYS.heapSummary);
    sameKeys(golden('types'), PROTOCOL_KEYS.heapTypes);
    sameKeys(golden('types').rows[0], PROTOCOL_KEYS.heapTypeRow);
    sameKeys(golden('instances').rows[0], PROTOCOL_KEYS.heapInstanceRow);
    sameKeys(golden('object'), PROTOCOL_KEYS.heapObject);
    sameKeys(golden('diff'), PROTOCOL_KEYS.heapDiff);
    sameKeys(golden('diff').rows[0], PROTOCOL_KEYS.heapDiffRow);
    sameKeys(golden('trend').rows[0], PROTOCOL_KEYS.heapTrendRow);
  });
});

function fake() {
  const listeners = new Set<(d: unknown) => void>();
  const request = vi.fn(async (type: string, _params?: unknown, _options?: unknown) => {
    if (type === 'snapshot.take') {
      listeners.forEach((l) => l({ requestId: 1, phase: 'objects', percent: 0, objects: 10 }));
      return golden('snapshot');
    }
    return type === 'snapshot.list' ? { snapshots: [golden('snapshot').snapshot] } : golden(type.split('.')[1]);
  });
  const on = (_event: string, cb: (d: unknown) => void) => {
    listeners.add(cb);
    return () => void listeners.delete(cb);
  };
  const client = { request, on } as unknown as ConstructorParameters<typeof HeapQueries>[0];
  return { queries: new HeapQueries(client, { sessionsDir: 'C:/data', workspaceKey: 'ws' }), request, listeners };
}

describe('HeapQueries', () => {
  it('collects garbage first by default, reports progress and unsubscribes', async () => {
    const { queries, request, listeners } = fake();
    const progress = vi.fn();
    const snapshot = await queries.take(7, {}, { onProgress: progress });
    expect(snapshot.name).toBe('Before');
    expect(request.mock.calls[0][1]).toMatchObject({ pid: 7, collectFirst: true, workspaceKey: 'ws' });
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'objects' }));
    expect(listeners.size).toBe(0);
  });

  it('sends the snapshot ids and filters of each query', async () => {
    const { queries, request } = fake();
    await queries.types('s1', { myCodeOnly: true, limit: 20 });
    await queries.instances('s1', 3, { offset: 40 });
    await queries.diff('s1', 's2');
    expect((await queries.list())).toHaveLength(1);
    expect(request.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ['heap.types', expect.objectContaining({ snapshotId: 's1', myCodeOnly: true, limit: 20 })],
      ['heap.instances', expect.objectContaining({ snapshotId: 's1', typeId: 3, offset: 40 })],
      ['heap.diff', expect.objectContaining({ a: 's1', b: 's2' })],
      ['snapshot.list', { sessionsDir: 'C:/data', workspaceKey: 'ws' }],
    ]);
  });
});

const row = (p: Partial<HeapDiffRow>): HeapDiffRow => ({
  type: 'LeakItem', module: 'App', countA: 10_000, countB: 11_000, deltaCount: 1000, bytesA: 320_000, bytesB: 369_152,
  deltaBytes: 49_152, isUserType: true, ...p,
});

describe('diff headlines', () => {
  it('say what changed in plain language', () => {
    expect(diffHeadline(row({}))).toBe('`LeakItem` grew by 1 000 objects (+48 KB)');
    expect(diffHeadline(row({ deltaCount: -1, deltaBytes: -32 }))).toBe('`LeakItem` shrank by 1 object (−32 B)');
    expect(diffHeadline(row({ countA: 0, countB: 2, deltaCount: 2, deltaBytes: 64 }))).toBe('`LeakItem` is new: 2 objects (+64 B)');
    expect(diffHeadline(row({ deltaCount: 0, deltaBytes: 2 * 1024 * 1024 }))).toBe('`LeakItem` has the same number of objects, using +2 MB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('put your own types first and ignore shrinking ones', () => {
    const lines = diffHeadlines([
      row({ type: 'System.String', isUserType: false, deltaBytes: 1e6 }),
      row({ type: 'Mine', deltaBytes: 10 }),
      row({ type: 'Gone', deltaBytes: -10 }),
    ]);
    expect(lines.map((l) => l.split('`')[1])).toEqual(['Mine', 'System.String']);
  });
});
