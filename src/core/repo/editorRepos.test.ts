import { beforeEach, describe, expect, it } from 'vitest';
import { DaftarDB } from '../db/dexie';
import { MIGRATIONS } from '../db/migrations';
import { createAssetRepo } from './assetRepo';
import { createLinkRepo } from './linkRepo';

let counter = 0;
const freshDb = (): DaftarDB => new DaftarDB(`editor-test-${(counter += 1)}-${Math.random()}`);

describe('schema v2', () => {
  it('is append-only: v1 is untouched, v2 adds assets + links, v3 only adds databases, v4 only adds searchIndex + backups, v5 relations, v6 snapshots', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(MIGRATIONS[5]?.stores).toEqual({ snapshots: 'id, pageId, [pageId+createdAt], createdAt' });
    expect(MIGRATIONS[2]?.stores).toEqual({ databases: 'pageId' });
    expect(MIGRATIONS[3]?.stores).toEqual({ searchIndex: 'key', backups: 'id, createdAt' });
    expect(MIGRATIONS[1]?.stores['assets']).toBe('id, pageId');
    expect(MIGRATIONS[1]?.stores['links']).toBe('[sourceId+targetId], sourceId, targetId');
  });
});

describe('linkRepo', () => {
  let db: DaftarDB;
  beforeEach(() => {
    db = freshDb();
  });

  it("replaces a page's outgoing edges atomically and ignores self-links/duplicates", async () => {
    const repo = createLinkRepo(db);
    await repo.replaceFor('a', ['b', 'c', 'b', 'a']);
    expect((await repo.listAll()).map((l) => `${l.sourceId}>${l.targetId}`).sort()).toEqual([
      'a>b',
      'a>c',
    ]);
    await repo.replaceFor('a', ['c']);
    expect((await repo.listAll()).map((l) => l.targetId)).toEqual(['c']);
    await repo.replaceFor('a', []);
    expect(await repo.listAll()).toEqual([]);
  });

  it('removes edges in both directions when pages are deleted', async () => {
    const repo = createLinkRepo(db);
    await repo.replaceFor('a', ['b']);
    await repo.replaceFor('c', ['a']);
    await repo.replaceFor('d', ['e']);
    await repo.removeForPages(['a']);
    expect((await repo.listAll()).map((l) => l.sourceId)).toEqual(['d']);
  });
});

describe('assetRepo', () => {
  it('stores blobs and finds assets by page', async () => {
    const repo = createAssetRepo(freshDb());
    const base = { name: 'a.png', type: 'image/png', size: 3, createdAt: 1 };
    await repo.put({ ...base, id: 'x', pageId: 'p1', blob: new Blob(['abc']) });
    await repo.put({ ...base, id: 'y', pageId: 'p2', blob: new Blob(['abc']) });
    expect((await repo.get('x'))?.type).toBe('image/png');
    expect(await repo.idsForPages(['p1'])).toEqual(['x']);
    await repo.deleteMany(['x']);
    expect(await repo.get('x')).toBeUndefined();
  });
});
