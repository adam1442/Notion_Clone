import type { ID, Page } from '../model/types';
import {
  getChildren,
  getDescendants,
  orderForPosition,
  wouldCreateCycle,
  type TreeIndex,
} from './tree';

/**
 * Pure planners. Each returns the *new versions of the records that change*; the store applies
 * them optimistically and the repository persists them in one transaction. Keeping the logic
 * here (not in the store) makes every tree rule unit-testable without React, Dexie or timers.
 */

export class CycleError extends Error {
  constructor(id: ID, parentId: ID | null) {
    super(`Moving page ${id} under ${String(parentId)} would create a cycle`);
    this.name = 'CycleError';
  }
}

export interface NewPageInit {
  id: ID;
  parentId: ID | null;
  now: number;
  title?: string;
  icon?: string | null;
  kind?: Page['kind'];
  content?: unknown | null;
  /** Insert position among live siblings; defaults to the end. */
  position?: number;
}

function requirePage(index: TreeIndex, id: ID): Page {
  const page = index.byId.get(id);
  if (!page) throw new Error(`Page not found: ${id}`);
  return page;
}

function liveChildren(index: TreeIndex, parentId: ID | null, excludeId?: ID): Page[] {
  return getChildren(index, parentId).filter((p) => p.archivedAt === null && p.id !== excludeId);
}

export function planCreate(index: TreeIndex, init: NewPageInit): Page {
  const siblings = liveChildren(index, init.parentId);
  const order = orderForPosition(siblings, init.position ?? siblings.length);
  return {
    id: init.id,
    parentId: init.parentId,
    kind: init.kind ?? 'page',
    title: init.title ?? '',
    icon: init.icon ?? null,
    cover: null,
    order,
    content: init.content ?? null,
    props: {},
    isFavorite: false,
    archivedAt: null,
    createdAt: init.now,
    updatedAt: init.now,
  };
}

/**
 * Moves a page under `parentId` at `position` among that parent's live children
 * (counted *without* the moving page). Exactly one record changes.
 */
export function planMove(
  index: TreeIndex,
  id: ID,
  parentId: ID | null,
  position: number,
  now: number,
): Page {
  const page = requirePage(index, id);
  if (parentId !== null) requirePage(index, parentId);
  if (wouldCreateCycle(index, id, parentId)) throw new CycleError(id, parentId);
  const siblings = liveChildren(index, parentId, id);
  return { ...page, parentId, order: orderForPosition(siblings, position), updatedAt: now };
}

/**
 * Deep copy of a live subtree. The copy of the root sits directly after the original; copied
 * descendants keep their relative order (so no re-indexing is needed).
 */
export function planDuplicate(
  index: TreeIndex,
  id: ID,
  now: number,
  makeId: () => ID,
  titleSuffix: string,
): Page[] {
  return planDuplicateTree(index, id, now, makeId, titleSuffix).copies;
}

/** Same as `planDuplicate`, also returning old id → new id (databases need it to clone their meta). */
export function planDuplicateTree(
  index: TreeIndex,
  id: ID,
  now: number,
  makeId: () => ID,
  titleSuffix: string,
): { copies: Page[]; idMap: ReadonlyMap<ID, ID> } {
  const root = requirePage(index, id);
  const siblings = liveChildren(index, root.parentId);
  const at = siblings.findIndex((p) => p.id === id);
  const rootOrder = orderForPosition(siblings, at + 1);

  const idMap = new Map<ID, ID>([[id, makeId()]]);
  const copies: Page[] = [];
  const copy = (source: Page, parentId: ID | null, order: string): void => {
    const newId = idMap.get(source.id);
    if (newId === undefined) throw new Error('Unreachable: id map is filled before copy');
    const isRoot = source.id === id;
    copies.push({
      ...source,
      id: newId,
      parentId,
      order,
      title: isRoot ? `${source.title} ${titleSuffix}`.trim() : source.title,
      props: { ...source.props },
      isFavorite: false,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    for (const child of liveChildren(index, source.id)) {
      const childId = makeId();
      idMap.set(child.id, childId);
      copy(child, newId, child.order);
    }
  };
  copy(root, root.parentId, rootOrder);
  return { copies, idMap };
}

/** Soft-deletes a page and every live descendant with one shared timestamp. */
export function planArchive(index: TreeIndex, id: ID, now: number): Page[] {
  const page = requirePage(index, id);
  if (page.archivedAt !== null) return [];
  const changed: Page[] = [{ ...page, archivedAt: now, updatedAt: now }];
  for (const descendant of getDescendants(index, id)) {
    if (descendant.archivedAt === null) changed.push({ ...descendant, archivedAt: now });
  }
  return changed;
}

/**
 * Undoes `planArchive`: restores the page and the descendants archived *together with it*
 * (same timestamp). Descendants trashed earlier on their own stay in the trash. If the parent
 * is gone or still archived, the page returns to the root so it is never hidden.
 */
export function planRestore(index: TreeIndex, id: ID, now: number): Page[] {
  const page = requirePage(index, id);
  const stamp = page.archivedAt;
  if (stamp === null) return [];

  const parent = page.parentId !== null ? index.byId.get(page.parentId) : undefined;
  const parentIsLive = parent !== undefined && parent.archivedAt === null;
  const parentId = parentIsLive ? page.parentId : null;
  const order = parentIsLive
    ? page.order
    : orderForPosition(liveChildren(index, null), Number.POSITIVE_INFINITY);

  const changed: Page[] = [{ ...page, parentId, order, archivedAt: null, updatedAt: now }];
  const visit = (parentKey: ID): void => {
    for (const child of getChildren(index, parentKey)) {
      if (child.archivedAt !== stamp) continue;
      changed.push({ ...child, archivedAt: null });
      visit(child.id);
    }
  };
  visit(id);
  return changed;
}

/** Ids removed by a permanent delete: the page and *all* descendants, archived or not. */
export function planDelete(index: TreeIndex, id: ID): ID[] {
  requirePage(index, id);
  return [id, ...getDescendants(index, id).map((p) => p.id)];
}

/**
 * Entries shown in the trash: archived pages whose parent is not itself archived. Children
 * trashed together with their parent are restored/deleted through the parent.
 */
export function trashRoots(index: TreeIndex): Page[] {
  const roots: Page[] = [];
  for (const page of index.byId.values()) {
    if (page.archivedAt === null) continue;
    const parent = page.parentId !== null ? index.byId.get(page.parentId) : undefined;
    if (parent && parent.archivedAt !== null) continue;
    roots.push(page);
  }
  return roots.sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0) || (a.id < b.id ? -1 : 1));
}
