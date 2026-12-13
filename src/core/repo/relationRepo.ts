import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { Change } from '../database/ops';
import type { DatabaseMeta } from '../model/database';
import type { ID } from '../model/types';
import { deriveAllEdges, edgesOfRow, relationPropIdsOf, type RelationEdge } from '../relations/edges';

/**
 * Keeps the derived `relations` table consistent with a committed `Change`. Called INSIDE the
 * transaction of `databaseRepo.commit`, so a relation edit and its index can never disagree.
 */
export async function syncRelationIndex(
  db: DaftarDB,
  change: Change,
  writtenMetas: readonly DatabaseMeta[],
): Promise<void> {
  if (change.upsert.length === 0 && change.remove.length === 0 && writtenMetas.length === 0) return;
  const metaCache = new Map<ID, DatabaseMeta | undefined>(writtenMetas.map((m) => [m.pageId, m]));
  const metaOf = async (id: ID): Promise<DatabaseMeta | undefined> => {
    if (!metaCache.has(id)) metaCache.set(id, await db.databases.get(id));
    return metaCache.get(id);
  };

  const fromIds = [...change.upsert.map((p) => p.id), ...change.remove];
  if (fromIds.length > 0) await db.relations.where('fromRowId').anyOf(fromIds).delete();
  if (change.remove.length > 0) await db.relations.where('toRowId').anyOf(change.remove).delete();

  const edges: RelationEdge[] = [];
  for (const page of change.upsert) {
    if (page.parentId === null) continue;
    const propIds = relationPropIdsOf(await metaOf(page.parentId));
    if (propIds.length > 0) edges.push(...edgesOfRow(page, propIds));
  }
  if (edges.length > 0) await db.relations.bulkPut(edges);
}

export interface RelationRepo {
  /** Rows (with the property) that reference `toRowId`. */
  referencing(toRowId: ID): Promise<RelationEdge[]>;
  /** Rebuilds the whole index from pages + metas (after import / restore). */
  rebuildAll(): Promise<void>;
  clear(): Promise<void>;
}

export function createRelationRepo(db: DaftarDB): RelationRepo {
  return {
    referencing: (toRowId) => db.relations.where('toRowId').equals(toRowId).toArray(),
    rebuildAll: () =>
      db.transaction('rw', [db.pages, db.databases, db.relations], async () => {
        const [pages, metas] = await Promise.all([db.pages.toArray(), db.databases.toArray()]);
        await db.relations.clear();
        await db.relations.bulkPut(deriveAllEdges(pages, metas));
      }),
    clear: () => db.relations.clear(),
  };
}

export const relationRepo: RelationRepo = createRelationRepo(getDb());
