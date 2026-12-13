import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { ID, PageLink } from '../model/types';

/**
 * Persistence of the derived backlinks index (`links` table). It is derived data: the page
 * content is the source of truth, and `replaceFor` rewrites one page's outgoing edges atomically
 * every time that page's content is saved.
 */
export interface LinkRepo {
  listAll(): Promise<PageLink[]>;
  replaceFor(sourceId: ID, targetIds: readonly ID[]): Promise<void>;
  /** Removes every edge that starts or ends at one of the pages (permanent delete). */
  removeForPages(ids: readonly ID[]): Promise<void>;
}

export function createLinkRepo(db: DaftarDB): LinkRepo {
  return {
    listAll: () => db.links.toArray(),
    replaceFor: (sourceId, targetIds) =>
      db.transaction('rw', db.links, async () => {
        await db.links.where('sourceId').equals(sourceId).delete();
        const unique = [...new Set(targetIds)].filter((id) => id !== sourceId);
        if (unique.length > 0) {
          await db.links.bulkPut(unique.map((targetId) => ({ sourceId, targetId })));
        }
      }),
    removeForPages: async (ids) => {
      if (ids.length === 0) return;
      await db.transaction('rw', db.links, async () => {
        await db.links
          .where('sourceId')
          .anyOf([...ids])
          .delete();
        await db.links
          .where('targetId')
          .anyOf([...ids])
          .delete();
      });
    },
  };
}

export const linkRepo: LinkRepo = createLinkRepo(getDb());
