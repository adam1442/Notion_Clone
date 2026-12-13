import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { Change } from '../database/ops';
import type { DatabaseMeta } from '../model/database';
import type { ID } from '../model/types';
import { syncRelationIndex } from './relationRepo';

/**
 * Persistence for database definitions. `commit` writes row pages and the meta in ONE transaction:
 * a half-applied schema change (meta says "column X is a select" while rows still hold text) is
 * the worst failure mode of a database feature, so it must be impossible, not merely unlikely.
 */
export interface DatabaseRepo {
  listAll(): Promise<DatabaseMeta[]>;
  put(meta: DatabaseMeta): Promise<void>;
  commit(change: Change): Promise<void>;
  deleteMany(pageIds: readonly ID[]): Promise<void>;
  clear(): Promise<void>;
}

export function createDatabaseRepo(db: DaftarDB): DatabaseRepo {
  return {
    listAll: () => db.databases.toArray(),
    put: async (meta) => {
      await db.databases.put(meta);
    },
    commit: (change) =>
      db.transaction('rw', [db.pages, db.databases, db.relations], async () => {
        if (change.upsert.length > 0) await db.pages.bulkPut(change.upsert);
        if (change.remove.length > 0) await db.pages.bulkDelete(change.remove);
        const metas = [...(change.meta ? [change.meta] : []), ...(change.extraMetas ?? [])];
        if (metas.length > 0) await db.databases.bulkPut(metas);
        await syncRelationIndex(db, change, metas);
      }),
    deleteMany: async (pageIds) => {
      if (pageIds.length === 0) return;
      await db.databases.bulkDelete([...pageIds]);
    },
    clear: () => db.databases.clear(),
  };
}

export const databaseRepo: DatabaseRepo = createDatabaseRepo(getDb());
