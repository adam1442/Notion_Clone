import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { ID, Page } from '../model/types';

/**
 * Persistence boundary for pages. Deliberately dumb (no tree logic): the pure planners in
 * core/lib/pageOps decide *what* changes, the repository only stores it, so every
 * multi-record operation is one atomic transaction.
 */
export interface PageRepo {
  listAll(): Promise<Page[]>;
  get(id: ID): Promise<Page | undefined>;
  putMany(pages: readonly Page[]): Promise<void>;
  patch(id: ID, changes: Partial<Omit<Page, 'id'>>): Promise<void>;
  deleteMany(ids: readonly ID[]): Promise<void>;
  clear(): Promise<void>;
}

export function createPageRepo(db: DaftarDB): PageRepo {
  return {
    listAll: () => db.pages.toArray(),
    get: (id) => db.pages.get(id),
    putMany: async (pages) => {
      if (pages.length === 0) return;
      await db.pages.bulkPut([...pages]);
    },
    patch: async (id, changes) => {
      await db.pages.update(id, changes);
    },
    deleteMany: async (ids) => {
      if (ids.length === 0) return;
      await db.pages.bulkDelete([...ids]);
    },
    clear: () => db.pages.clear(),
  };
}

/** App-wide instance. Dexie connects lazily on first query, so creating it here is free. */
export const pageRepo: PageRepo = createPageRepo(getDb());
