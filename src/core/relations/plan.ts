import { mergeChanges, NO_CHANGE, type Change } from '../database/ops';
import type { DatabaseMeta, Property } from '../model/database';
import type { ID, Page } from '../model/types';
import { relationIds } from './edges';

/** The slice of workspace state the relation planners read. */
export interface RelWorld {
  pages: Readonly<Record<ID, Page>>;
  metas: Readonly<Record<ID, DatabaseMeta>>;
}

function withIds(page: Page, propId: ID, ids: readonly string[], now: number): Page {
  const props = { ...page.props };
  if (ids.length === 0) delete props[propId];
  else props[propId] = [...ids];
  return { ...page, props, updatedAt: now };
}

/** Rows of `databaseId` that may be linked (live rows only). */
export function isLinkableRow(world: RelWorld, databaseId: ID, rowId: ID): boolean {
  const row = world.pages[rowId];
  return row !== undefined && row.parentId === databaseId && row.archivedAt === null;
}

/**
 * Sets the relation cell of one row. For a two-way relation the mirrored property of every added or
 * removed target row is updated in the SAME Change, so both sides stay in sync and one undo step
 * reverts both.
 */
export function planSetRelation(
  world: RelWorld,
  rowId: ID,
  propId: ID,
  nextIds: readonly ID[],
  now: number,
): Change {
  const row = world.pages[rowId];
  const meta = row?.parentId ? world.metas[row.parentId] : undefined;
  const prop = meta?.properties.find((p) => p.id === propId);
  if (!row || !meta || !prop || prop.type !== 'relation' || !prop.relation) return NO_CHANGE;
  const { targetDatabaseId, reversePropId } = prop.relation;

  const next = [...new Set(nextIds)].filter((id) => isLinkableRow(world, targetDatabaseId, id));
  const before = relationIds(row, propId);
  if (before.length === next.length && before.every((id, i) => id === next[i])) return NO_CHANGE;

  const out = new Map<ID, Page>();
  out.set(row.id, withIds(row, propId, next, now));
  if (reversePropId) {
    const added = next.filter((id) => !before.includes(id));
    const removed = before.filter((id) => !next.includes(id));
    for (const targetId of [...added, ...removed]) {
      const target = out.get(targetId) ?? world.pages[targetId];
      if (!target) continue;
      const current = relationIds(target, reversePropId);
      const updated = added.includes(targetId)
        ? current.includes(row.id)
          ? current
          : [...current, row.id]
        : current.filter((id) => id !== row.id);
      out.set(targetId, withIds(target, reversePropId, updated, now));
    }
  }
  return { upsert: [...out.values()], remove: [] };
}

/**
 * Removes references to rows that are going away (archived or permanently deleted) from every row
 * of every database, in one Change. Merge it with the deletion itself so deletion + cleanup is one
 * transaction and one undo step.
 */
export function planCleanupReferences(world: RelWorld, goneIds: readonly ID[], now: number): Change {
  if (goneIds.length === 0) return NO_CHANGE;
  const gone = new Set(goneIds);
  const relationProps = new Map<ID, ID[]>();
  for (const meta of Object.values(world.metas)) {
    const ids = meta.properties.filter((p) => p.type === 'relation').map((p) => p.id);
    if (ids.length > 0) relationProps.set(meta.pageId, ids);
  }
  if (relationProps.size === 0) return NO_CHANGE;
  const upsert: Page[] = [];
  for (const page of Object.values(world.pages)) {
    if (page.parentId === null || gone.has(page.id)) continue;
    const propIds = relationProps.get(page.parentId);
    if (!propIds) continue;
    let next = page;
    for (const propId of propIds) {
      const ids = relationIds(page, propId);
      if (ids.some((id) => gone.has(id))) {
        next = withIds(next, propId, ids.filter((id) => !gone.has(id)), now);
      }
    }
    if (next !== page) upsert.push(next);
  }
  return { upsert, remove: [] };
}

export interface NewRelationInit {
  prop: Property;
  targetDatabaseId: ID;
  /** When set, a mirrored property with this id/name is added to the target database. */
  reverse: { id: ID; name: string } | null;
}

/** Adds a relation property (and its mirror) to the right metas. Views gain the column. */
export function planAddRelation(world: RelWorld, source: DatabaseMeta, init: NewRelationInit): Change {
  const target = world.metas[init.targetDatabaseId];
  if (!target) return NO_CHANGE;
  const prop: Property = {
    ...init.prop,
    type: 'relation',
    relation: { targetDatabaseId: init.targetDatabaseId, reversePropId: init.reverse?.id ?? null },
  };
  const addTo = (meta: DatabaseMeta, p: Property): DatabaseMeta => ({
    ...meta,
    properties: [...meta.properties, p],
    views: meta.views.map((v) => ({
      ...v,
      visibleProps: [...v.visibleProps, p.id],
      propOrder: [...v.propOrder, p.id],
    })),
  });
  const mirror: Property | null = init.reverse
    ? {
        id: init.reverse.id,
        name: init.reverse.name,
        type: 'relation',
        relation: { targetDatabaseId: source.pageId, reversePropId: prop.id },
      }
    : null;
  if (target.pageId === source.pageId) {
    let meta = addTo(source, prop);
    if (mirror) meta = addTo(meta, mirror);
    return { upsert: [], remove: [], meta };
  }
  return {
    upsert: [],
    remove: [],
    meta: addTo(source, prop),
    ...(mirror ? { extraMetas: [addTo(target, mirror)] } : {}),
  };
}

/**
 * Companion of `planDeleteProperty` for relations: also drops the mirrored property of the target
 * database (and the values stored in it). Rollups that used the relation become inert (they show
 * empty) instead of being deleted, so the user keeps their definition.
 */
export function planDeleteRelationMirror(world: RelWorld, prop: Property, now: number): Change {
  const reverseId = prop.relation?.reversePropId;
  const targetId = prop.relation?.targetDatabaseId;
  const target = targetId ? world.metas[targetId] : undefined;
  if (!reverseId || !target || !target.properties.some((p) => p.id === reverseId)) return NO_CHANGE;
  const stripped: DatabaseMeta = {
    ...target,
    properties: target.properties.filter((p) => p.id !== reverseId),
    views: target.views.map((v) => ({
      ...v,
      visibleProps: v.visibleProps.filter((id) => id !== reverseId),
      propOrder: v.propOrder.filter((id) => id !== reverseId),
      sorts: v.sorts.filter((s) => s.propId !== reverseId),
    })),
  };
  const upsert: Page[] = [];
  for (const page of Object.values(world.pages)) {
    if (page.parentId === target.pageId && page.props[reverseId] !== undefined) {
      upsert.push(withIds(page, reverseId, [], now));
    }
  }
  return mergeChanges({ upsert, remove: [], extraMetas: [stripped] });
}

/** In-memory reverse index: row id -> rows (and properties) that reference it. */
export function buildReverseIndex(world: RelWorld): Map<ID, { fromRowId: ID; propId: ID }[]> {
  const out = new Map<ID, { fromRowId: ID; propId: ID }[]>();
  for (const page of Object.values(world.pages)) {
    if (page.parentId === null || page.archivedAt !== null) continue;
    const meta = world.metas[page.parentId];
    if (!meta) continue;
    for (const prop of meta.properties) {
      if (prop.type !== 'relation') continue;
      for (const to of relationIds(page, prop.id)) {
        const list = out.get(to) ?? [];
        list.push({ fromRowId: page.id, propId: prop.id });
        out.set(to, list);
      }
    }
  }
  return out;
}

/** Turns an unconfigured relation property into a real one (and adds the mirror when two-way). */
export function planConfigureRelation(
  world: RelWorld,
  source: DatabaseMeta,
  propId: ID,
  targetDatabaseId: ID,
  mirror: { id: ID; name: string } | null,
): Change {
  const target = world.metas[targetDatabaseId];
  const prop = source.properties.find((p) => p.id === propId);
  if (!target || !prop || prop.type !== 'relation' || prop.relation) return NO_CHANGE;
  const configured: Property = {
    ...prop,
    relation: { targetDatabaseId, reversePropId: mirror?.id ?? null },
  };
  const mirrorProp: Property | null = mirror
    ? {
        id: mirror.id,
        name: mirror.name,
        type: 'relation',
        relation: { targetDatabaseId: source.pageId, reversePropId: propId },
      }
    : null;
  const addMirror = (meta: DatabaseMeta): DatabaseMeta =>
    mirrorProp
      ? {
          ...meta,
          properties: [...meta.properties, mirrorProp],
          views: meta.views.map((v) => ({
            ...v,
            visibleProps: [...v.visibleProps, mirrorProp.id],
            propOrder: [...v.propOrder, mirrorProp.id],
          })),
        }
      : meta;
  const nextSource: DatabaseMeta = {
    ...source,
    properties: source.properties.map((p) => (p.id === propId ? configured : p)),
  };
  if (target.pageId === source.pageId) return { upsert: [], remove: [], meta: addMirror(nextSource) };
  return {
    upsert: [],
    remove: [],
    meta: nextSource,
    ...(mirrorProp ? { extraMetas: [addMirror(target)] } : {}),
  };
}
