import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DaftarDB } from '../db/dexie';
import { createSnapshotRepo } from '../repo/snapshotRepo';
import { decodeJson, encodeJson, fnv1a } from './codec';
import { diffDocs, diffStats } from './diff';
import { autoSnapshotDue, DEFAULT_POLICY, selectForDeletion, type RetentionItem } from './policy';
import { createSnapshotService } from './service';

const H = 3_600_000;
const D = 24 * H;
const doc = (...texts: string[]) => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

describe('codec', () => {
  it('round-trips unicode in both encodings', async () => {
    const json = JSON.stringify({ a: 'سلام دنیا ‌می‌روم', n: [1, 2, 3] });
    const encoded = await encodeJson(json);
    expect(await decodeJson(encoded.enc, encoded.data)).toBe(json);
    expect(await decodeJson('json', json)).toBe(json);
  });

  it('compresses repetitive content when CompressionStream exists', async () => {
    const json = JSON.stringify(Array.from({ length: 500 }, () => ({ type: 'paragraph' })));
    const encoded = await encodeJson(json);
    if (encoded.enc === 'gzip') expect((encoded.data as Uint8Array).length).toBeLessThan(json.length / 4);
  });

  it('hashes deterministically', () => {
    expect(fnv1a('x')).toBe(fnv1a('x'));
    expect(fnv1a('x')).not.toBe(fnv1a('y'));
  });
});

describe('retention policy', () => {
  const now = 100 * D;
  const auto = (id: string, ago: number): RetentionItem => ({ id, createdAt: now - ago, kind: 'auto' });

  it('keeps every snapshot in the last hour (dense)', () => {
    const items = [auto('a', 1000), auto('b', 5 * 60_000), auto('c', 30 * 60_000)];
    expect(selectForDeletion(items, now)).toEqual([]);
  });

  it('keeps the newest per hour, day and week as snapshots age', () => {
    const hourBase = Math.floor((now - 3 * H) / H) * H;
    const sameHour = [
      { id: 'h1', createdAt: hourBase + 10 * 60_000, kind: 'auto' as const },
      { id: 'h2', createdAt: hourBase + 40 * 60_000, kind: 'auto' as const },
    ];
    expect(selectForDeletion(sameHour, now)).toEqual(['h1']);
    const dayBase = Math.floor((now - 5 * D) / D) * D;
    const sameDay = [
      { id: 'd1', createdAt: dayBase + 2 * H, kind: 'auto' as const },
      { id: 'd2', createdAt: dayBase + 9 * H, kind: 'auto' as const },
    ];
    expect(selectForDeletion(sameDay, now)).toEqual(['d1']);
    const weekBase = Math.floor((now - 60 * D) / (7 * D)) * 7 * D;
    const sameWeek = [
      { id: 'w1', createdAt: weekBase + D, kind: 'auto' as const },
      { id: 'w2', createdAt: weekBase + 3 * D, kind: 'auto' as const },
    ];
    expect(selectForDeletion(sameWeek, now)).toEqual(['w1']);
  });

  it('never thins manual or restore snapshots by age, and caps automatic ones', () => {
    const manual: RetentionItem[] = [
      { id: 'm1', createdAt: now - 90 * D, kind: 'manual' },
      { id: 'm2', createdAt: now - 90 * D + 1, kind: 'manual' },
      { id: 'r1', createdAt: now - 90 * D + 2, kind: 'restore' },
    ];
    expect(selectForDeletion(manual, now)).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) => auto(`x${i}`, (i + 1) * 30_000));
    const tight = { ...DEFAULT_POLICY, denseMs: 10 * H };
    expect(selectForDeletion(many, now, tight)).toHaveLength(60 - tight.maxAuto);
  });

  it('rate-limits automatic snapshots', () => {
    expect(autoSnapshotDue(null, 5)).toBe(true);
    expect(autoSnapshotDue(0, 60_000)).toBe(false);
    expect(autoSnapshotDue(0, DEFAULT_POLICY.minAutoIntervalMs)).toBe(true);
  });
});

describe('block diff', () => {
  it('reports added, removed, changed and unchanged blocks', () => {
    const before = doc('one', 'two three four', 'gone');
    const after = doc('one', 'two three five', 'new block entirely');
    const entries = diffDocs(before, after);
    expect(entries.map((e) => e.status)).toEqual(['same', 'changed', 'changed']);
    const second = entries[1];
    expect(second?.before?.text).toBe('two three four');
    expect(second?.after?.text).toBe('two three five');
  });

  it('detects pure insertions and deletions in the middle', () => {
    const entries = diffDocs(doc('a', 'b', 'c'), doc('a', 'x', 'y', 'b', 'c'));
    expect(diffStats(entries)).toEqual({ added: 2, removed: 0, changed: 0 });
    expect(diffStats(diffDocs(doc('a', 'b', 'c'), doc('a', 'c')))).toEqual({ added: 0, removed: 1, changed: 0 });
  });

  it('is empty-safe', () => {
    expect(diffDocs(null, null)).toEqual([]);
    expect(diffStats(diffDocs(null, doc('x')))).toEqual({ added: 1, removed: 0, changed: 0 });
  });
});

describe('snapshot service + repo', () => {
  const make = () => {
    const db = new DaftarDB(`snap-${Math.random()}`);
    const repo = createSnapshotRepo(db);
    return { db, repo, service: createSnapshotService(repo) };
  };

  it('stores, lists newest-first, loads and skips identical auto snapshots', async () => {
    const { service } = make();
    const page = { id: 'p1', title: 'T', content: doc('hello') };
    expect(await service.capture(page, 'auto', '', 1000)).not.toBeNull();
    expect(await service.capture(page, 'auto', '', 400_000)).toBeNull();
    await service.capture({ ...page, content: doc('hello world') }, 'manual', 'v2', 500_000);
    const list = await service.list('p1');
    expect(list.map((m) => m.kind)).toEqual(['manual', 'auto']);
    expect(list[0]?.label).toBe('v2');
    const first = list[1];
    const loaded = first ? await service.load(first.id) : null;
    expect(loaded?.content).toEqual(page.content);
  });

  it('does not capture pages without content and garbage-collects per page', async () => {
    const { service, repo } = make();
    expect(await service.capture({ id: 'e', title: '', content: null }, 'manual', '', 1)).toBeNull();
    await service.capture({ id: 'a', title: '', content: doc('1') }, 'manual', 'x', 1);
    await service.capture({ id: 'b', title: '', content: doc('2') }, 'manual', 'y', 2);
    expect(await repo.removeForPages(['a'])).toBe(1);
    expect((await repo.all()).map((r) => r.pageId)).toEqual(['b']);
  });

  it('exports portable files and re-imports them', async () => {
    const { service } = make();
    await service.capture({ id: 'a', title: 'A', content: doc('1') }, 'manual', 'x', 5);
    const files = await service.exportAll();
    expect(files[0]?.content).toEqual(doc('1'));
    const other = make();
    await other.service.importAll(files);
    expect((await other.service.list('a'))[0]?.label).toBe('x');
  });
});
