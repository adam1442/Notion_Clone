import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DaftarDB } from '../db/dexie';
import type { Bundle } from '../io/bundle';
import type { Asset, Page } from '../model/types';
import { createBackupRepo, createSearchIndexRepo, dayId, KEEP_DAILY, MAX_BACKUP_ASSET_BYTES } from './backupRepo';
import { createBundleRepo } from './bundleRepo';

const page = (id: string, extra: Partial<Page> = {}): Page => ({
  id, parentId: null, kind: 'page', title: id, icon: null, cover: null, order: 'a0', content: null,
  props: {}, isFavorite: false, archivedAt: null, createdAt: 1, updatedAt: 1, ...extra,
});
const asset = (id: string, size = 3): Asset => ({ id, pageId: 'a', name: 'x.png', type: 'image/png', size, createdAt: 1, blob: new Blob(['abc']) });

let db: DaftarDB;
beforeEach(async () => {
  db = new DaftarDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(async () => {
  db.close();
  await db.delete();
});

describe('bundleRepo', () => {
  it('commits pages, databases, assets and derived links in one go', async () => {
    const repo = createBundleRepo(db);
    const mention = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'pageMention', attrs: { pageId: 'b', label: 'B' } }] }] };
    await repo.commit({ pages: [page('a', { content: mention }), page('b')], databases: [], assets: [asset('as')] });
    const all = await repo.readAll();
    expect(all.pages.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(all.assets).toHaveLength(1);
    expect(await db.links.toArray()).toEqual([{ sourceId: 'a', targetId: 'b' }]);
  });

  it('is all-or-nothing: a failing record rolls back everything', async () => {
    const repo = createBundleRepo(db);
    await repo.commit({ pages: [page('keep')], databases: [], assets: [] });
    const poisoned = { ...asset('bad'), blob: (() => 1) as unknown as Blob };
    await expect(
      repo.commit({ pages: [page('new1'), page('new2')], databases: [], assets: [poisoned] }),
    ).rejects.toBeDefined();
    expect((await db.pages.toArray()).map((p) => p.id)).toEqual(['keep']);
  });

  it('replaceAll swaps the whole workspace but keeps settings', async () => {
    const repo = createBundleRepo(db);
    await db.settings.put({ key: 'prefs', value: { language: 'en' } });
    await repo.commit({ pages: [page('old')], databases: [], assets: [asset('oldAsset')] });
    const next: Bundle = { pages: [page('fresh')], databases: [], assets: [] };
    await repo.replaceAll(next);
    expect((await db.pages.toArray()).map((p) => p.id)).toEqual(['fresh']);
    expect(await db.assets.count()).toBe(0);
    expect(await db.settings.count()).toBe(1);
  });
});

describe('backupRepo', () => {
  it('creates daily snapshots once per day, skips empty workspaces and keeps the newest five', async () => {
    const repo = createBackupRepo(db);
    expect(await repo.ensureDaily(Date.now())).toBeNull();
    await db.pages.put(page('a'));
    const day = 86_400_000;
    const start = new Date(2024, 0, 10, 12).getTime();
    for (let i = 0; i < 7; i += 1) expect(await repo.ensureDaily(start + i * day)).not.toBeNull();
    expect(await repo.ensureDaily(start + 6 * day + 1000)).toBeNull();
    const list = await repo.list();
    expect(list).toHaveLength(KEEP_DAILY);
    expect(list[0]?.id).toBe(dayId(start + 6 * day));
    expect(list.at(-1)?.id).toBe(dayId(start + 2 * day));
  });

  it('manual slots are never pruned and can be restored from', async () => {
    const repo = createBackupRepo(db);
    await db.pages.put(page('a'));
    await db.assets.put(asset('as'));
    await repo.create('manual', 5);
    for (let i = 1; i <= 6; i += 1) await repo.create(`2024-01-0${i}`, i);
    await repo.prune();
    const ids = (await repo.list()).map((b) => b.id);
    expect(ids).toContain('manual');
    expect(ids).toHaveLength(KEEP_DAILY + 1);
    const record = await repo.get('manual');
    expect(record?.pages).toHaveLength(1);
    expect(record?.assets).toHaveLength(1);
    await repo.remove('manual');
    expect(await repo.get('manual')).toBeUndefined();
  });

  it('drops images from a snapshot above the size cap and says so', async () => {
    const repo = createBackupRepo(db);
    await db.pages.put(page('a'));
    await db.assets.put(asset('big', MAX_BACKUP_ASSET_BYTES + 1));
    const made = await repo.create('manual', 1);
    expect(made.assetsIncluded).toBe(false);
    expect((await repo.get('manual'))?.assets).toEqual([]);
  });
});

describe('searchIndexRepo', () => {
  it('saves and loads the single index record', async () => {
    const repo = createSearchIndexRepo(db);
    expect(await repo.load()).toBeUndefined();
    await repo.save({ version: 1, stamps: { a: '1' }, index: '{}', savedAt: 5 });
    expect(await repo.load()).toMatchObject({ key: 'main', version: 1, stamps: { a: '1' } });
  });
});
