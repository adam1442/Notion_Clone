import type { DatabaseMeta } from '../model/database';
import type { ID, Page } from '../model/types';

/**
 * One edge of the derived relation index (Dexie table `relations`, schema v5).
 *
 * Why a derived index and not just scanning `Page.props` (ADR-0009):
 *  - Reverse lookups ("which rows point at X?") would otherwise read every row of every database.
 *    The index answers in O(log n + k) through the `toRowId` index.
 *  - Permanent deletion and imports must clean dangling references inside ONE transaction, also for
 *    rows that are not loaded in memory; the index tells exactly which records to touch.
 *  - It is DERIVED: `Page.props` stays the single source of truth (export/import/backup carry only
 *    pages), and `deriveAllEdges` can rebuild the table at any time (migration, restore, repair).
 */
export interface RelationEdge {
  fromRowId: ID;
  propId: ID;
  toRowId: ID;
}

/** Ids stored in a relation cell (anything that is not a string array counts as empty). */
export function relationIds(page: Page, propId: ID): string[] {
  const value = page.props[propId];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** Edges of one row, given the ids of the relation properties of its database. */
export function edgesOfRow(page: Page, relationPropIds: readonly ID[]): RelationEdge[] {
  const out: RelationEdge[] = [];
  for (const propId of relationPropIds) {
    for (const toRowId of new Set(relationIds(page, propId))) {
      out.push({ fromRowId: page.id, propId, toRowId });
    }
  }
  return out;
}

export function relationPropIdsOf(meta: DatabaseMeta | undefined): ID[] {
  return (meta?.properties ?? []).filter((p) => p.type === 'relation').map((p) => p.id);
}

export function deriveAllEdges(
  pages: readonly Page[],
  metas: readonly DatabaseMeta[],
): RelationEdge[] {
  const relationProps = new Map(metas.map((m) => [m.pageId, relationPropIdsOf(m)]));
  const out: RelationEdge[] = [];
  for (const page of pages) {
    const ids = page.parentId === null ? undefined : relationProps.get(page.parentId);
    if (ids && ids.length > 0) out.push(...edgesOfRow(page, ids));
  }
  return out;
}
