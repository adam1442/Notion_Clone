import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import { extractMentionTargets } from '../editor/docQuery';
import type { Bundle } from '../io/bundle';
import type { PageLink } from '../model/types';
import type { SnapshotRecord } from '../versions/types';
import { createSnapshotService } from '../versions/service';
import { createSnapshotRepo } from './snapshotRepo';

/**
 * Whole-workspace persistence used by import, restore and templates. Every write is ONE Dexie
 * transaction over pages + databases + assets + links, so an import either lands completely or not at
 * all (a failure — quota, a bad record, a closed tab — aborts and rolls everything back).
 */
export interface BundleRepo {
  readAll(): Promise<Bundle>;
  /** Ids of every stored asset (cheap: keys only), used to decide what a merge still has to add. */
  assetIds(): Promise<string[]>;
  /** Adds/overwrites the records of the bundle; nothing else is touched. */
  commit(bundle: Bundle): Promise<void>;
  /** Replaces the entire workspace with the bundle (restore from backup). Settings are kept. */
  replaceAll(bundle: Bundle): Promise<void>;
}

function linksOf(bundle: Bundle): PageLink[] {
  const links: PageLink[] = [];
  for (const page of bundle.pages) {
    for (const targetId of new Set(extractMentionTargets(page.content))) {
      if (targetId !== page.id) links.push({ sourceId: page.id, targetId });
    }
  }
  return links;
}

export function createBundleRepo(db: DaftarDB): BundleRepo {
  const snapshots = createSnapshotService(createSnapshotRepo(db));
  const write = async (bundle: Bundle, encoded: SnapshotRecord[]): Promise<void> => {
    await db.pages.bulkPut(bundle.pages);
    await db.databases.bulkPut(bundle.databases);
    await db.assets.bulkPut(bundle.assets);
    await db.snapshots.bulkPut(encoded);
    // Derived backlinks of the written pages are rebuilt from their content.
    await db.links
      .where('sourceId')
      .anyOf(bundle.pages.map((p) => p.id))
      .delete();
    await db.links.bulkPut(linksOf(bundle));
  };
  return {
    assetIds: () => db.assets.toCollection().primaryKeys(),
    readAll: async () => {
      const base = await db.transaction('r', db.pages, db.databases, db.assets, async () => ({
        pages: await db.pages.toArray(),
        databases: await db.databases.toArray(),
        assets: await db.assets.toArray(),
      }));
      // Decoding is async non-IndexedDB work, so it happens outside the transaction (it would auto-commit).
      const history = await snapshots.exportAll();
      return history.length > 0 ? { ...base, snapshots: history } : base;
    },
    commit: async (bundle) => {
      const encoded = await snapshots.prepare(bundle.snapshots ?? []);
      await db.transaction('rw', db.pages, db.databases, db.assets, db.links, db.snapshots, () =>
        write(bundle, encoded),
      );
    },
    replaceAll: async (bundle) => {
      const encoded = await snapshots.prepare(bundle.snapshots ?? []);
      await db.transaction('rw', db.pages, db.databases, db.assets, db.links, db.snapshots, async () => {
        await Promise.all([
          db.pages.clear(),
          db.databases.clear(),
          db.assets.clear(),
          db.links.clear(),
          db.snapshots.clear(),
        ]);
        await write(bundle, encoded);
      });
    },
  };
}

export const bundleRepo: BundleRepo = createBundleRepo(getDb());
