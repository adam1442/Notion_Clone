import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { ID } from '../model/types';
import type { SnapshotRecord } from '../versions/types';

/** Dumb persistence for the `snapshots` table (schema v6). Policy lives in core/versions/service.ts. */
export interface SnapshotRepo {
  put(record: SnapshotRecord): Promise<void>;
  bulkPut(records: readonly SnapshotRecord[]): Promise<void>;
  get(id: ID): Promise<SnapshotRecord | undefined>;
  /** Newest first. */
  listByPage(pageId: ID): Promise<SnapshotRecord[]>;
  all(): Promise<SnapshotRecord[]>;
  remove(ids: readonly ID[]): Promise<void>;
  /** Garbage collection when pages are permanently deleted. Returns how many were removed. */
  removeForPages(pageIds: readonly ID[]): Promise<number>;
  clear(): Promise<void>;
}

export function createSnapshotRepo(db: DaftarDB): SnapshotRepo {
  return {
    put: async (record) => {
      await db.snapshots.put(record);
    },
    bulkPut: async (records) => {
      await db.snapshots.bulkPut([...records]);
    },
    get: (id) => db.snapshots.get(id),
    listByPage: async (pageId) =>
      (await db.snapshots.where('pageId').equals(pageId).toArray()).sort((a, b) => b.createdAt - a.createdAt),
    all: () => db.snapshots.toArray(),
    remove: async (ids) => {
      await db.snapshots.bulkDelete([...ids]);
    },
    removeForPages: (pageIds) => db.snapshots.where('pageId').anyOf([...pageIds]).delete(),
    clear: () => db.snapshots.clear(),
  };
}

export const snapshotRepo: SnapshotRepo = createSnapshotRepo(getDb());
