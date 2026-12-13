import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { BackupRecord, SearchIndexRecord } from '../model/types';

/** Rotating local safety copies. Daily snapshots use the date as id and only the newest `KEEP_DAILY` survive. */
export const KEEP_DAILY = 5;
/** Above this many bytes of images a snapshot stores text only (flagged `assetsIncluded: false`). */
export const MAX_BACKUP_ASSET_BYTES = 50 * 1024 * 1024;
export const MANUAL_SLOT = 'manual';
export const PRE_RESTORE_SLOT = 'pre-restore';

const DAILY_ID = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar date, so "daily" follows the user's day, not UTC. */
export function dayId(now: number): string {
  const d = new Date(now);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface BackupSummary {
  id: string;
  createdAt: number;
  pageCount: number;
  assetsIncluded: boolean;
}

export interface BackupRepo {
  /** Writes (or replaces) the snapshot stored under `id`. */
  create(id: string, now: number): Promise<BackupSummary>;
  list(): Promise<BackupSummary[]>;
  get(id: string): Promise<BackupRecord | undefined>;
  remove(id: string): Promise<void>;
  /** Deletes the oldest daily snapshots beyond `keep`; returns how many were removed. */
  prune(keep?: number): Promise<number>;
  /** Creates today's snapshot unless it exists or the workspace is empty. */
  ensureDaily(now: number): Promise<BackupSummary | null>;
}

export function createBackupRepo(db: DaftarDB): BackupRepo {
  const summary = (r: BackupRecord): BackupSummary => ({
    id: r.id,
    createdAt: r.createdAt,
    pageCount: r.pageCount,
    assetsIncluded: r.assetsIncluded,
  });
  const repo: BackupRepo = {
    create: async (id, now) => {
      const record = await db.transaction('r', db.pages, db.databases, db.assets, db.snapshots, async () => {
        const pages = await db.pages.toArray();
        const databases = await db.databases.toArray();
        let assets = await db.assets.toArray();
        const total = assets.reduce((sum, a) => sum + a.size, 0);
        const assetsIncluded = total <= MAX_BACKUP_ASSET_BYTES;
        if (!assetsIncluded) assets = [];
        const snapshots = await db.snapshots.toArray();
        return { id, createdAt: now, pageCount: pages.length, assetsIncluded, pages, databases, assets, snapshots };
      });
      await db.backups.put(record);
      return summary(record);
    },
    list: async () => {
      const all = await db.backups.toArray();
      return all.map(summary).sort((a, b) => b.createdAt - a.createdAt);
    },
    get: (id) => db.backups.get(id),
    remove: async (id) => {
      await db.backups.delete(id);
    },
    prune: async (keep = KEEP_DAILY) => {
      const keys = (await db.backups.toCollection().primaryKeys()).filter((k) => DAILY_ID.test(k)).sort();
      const stale = keys.slice(0, Math.max(0, keys.length - keep));
      await db.backups.bulkDelete(stale);
      return stale.length;
    },
    ensureDaily: async (now) => {
      const id = dayId(now);
      if (await db.backups.get(id)) return null;
      if ((await db.pages.count()) === 0) return null;
      const made = await repo.create(id, now);
      await repo.prune();
      return made;
    },
  };
  return repo;
}

export const backupRepo: BackupRepo = createBackupRepo(getDb());

// ---- persisted search index ----

export const SEARCH_INDEX_KEY = 'main';

export interface SearchIndexRepo {
  load(): Promise<SearchIndexRecord | undefined>;
  save(record: Omit<SearchIndexRecord, 'key'>): Promise<void>;
}

export function createSearchIndexRepo(db: DaftarDB): SearchIndexRepo {
  return {
    load: () => db.searchIndex.get(SEARCH_INDEX_KEY),
    save: async (record) => {
      await db.searchIndex.put({ ...record, key: SEARCH_INDEX_KEY });
    },
  };
}

export const searchIndexRepo: SearchIndexRepo = createSearchIndexRepo(getDb());
