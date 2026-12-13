import { beforeEach, describe, expect, it } from 'vitest';
import { makePage } from '@/test/factories';
import { DaftarDB } from '../db/dexie';
import { MIGRATIONS } from '../db/migrations';
import { createPageRepo } from './pageRepo';
import { createSettingsRepo } from './settingsRepo';

let counter = 0;
function freshDb(): DaftarDB {
  counter += 1;
  return new DaftarDB(`test-${counter}-${Math.random()}`);
}

describe('schema', () => {
  it('has a versioned migration list starting at v1 with the specified indexes', () => {
    expect(MIGRATIONS[0]?.version).toBe(1);
    expect(MIGRATIONS[0]?.stores['pages']).toBe(
      'id, parentId, [parentId+order], archivedAt, updatedAt',
    );
    expect(MIGRATIONS[0]?.stores['settings']).toBe('key');
  });
});

describe('pageRepo', () => {
  let db: DaftarDB;
  beforeEach(() => {
    db = freshDb();
  });

  it('stores, lists, patches and deletes pages', async () => {
    const repo = createPageRepo(db);
    await repo.putMany([makePage({ id: 'a' }), makePage({ id: 'b', parentId: 'a' })]);
    expect((await repo.listAll()).map((p) => p.id).sort()).toEqual(['a', 'b']);
    await repo.patch('a', { title: 'Renamed' });
    expect((await repo.get('a'))?.title).toBe('Renamed');
    await repo.deleteMany(['a', 'b']);
    expect(await repo.listAll()).toEqual([]);
  });

  it('queries children through the compound index', async () => {
    const repo = createPageRepo(db);
    await repo.putMany([
      makePage({ id: 'p' }),
      makePage({ id: 'k2', parentId: 'p', order: 'b' }),
      makePage({ id: 'k1', parentId: 'p', order: 'a' }),
    ]);
    const kids = await db.pages
      .where('[parentId+order]')
      .between(['p', ''], ['p', '\uffff'])
      .toArray();
    expect(kids.map((p) => p.id)).toEqual(['k1', 'k2']);
  });

  it('patching a missing page is a harmless no-op', async () => {
    await expect(createPageRepo(db).patch('ghost', { title: 'x' })).resolves.toBeUndefined();
  });
});

describe('settingsRepo', () => {
  it('round-trips structured values', async () => {
    const repo = createSettingsRepo(freshDb());
    expect(await repo.get('missing')).toBeUndefined();
    await repo.set('prefs', { language: 'en' });
    expect(await repo.get('prefs')).toEqual({ language: 'en' });
  });
});
