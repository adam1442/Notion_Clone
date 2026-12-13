import type { ID, Page } from '../model/types';
import { generateKeyBetween } from './fractionalIndex';

/**
 * Read-only tree view over a flat list of pages. Pure functions only: the UI derives its
 * rendering model from this and the store/repositories never need to know about nesting.
 */
export interface TreeIndex {
  byId: ReadonlyMap<ID, Page>;
  /** Children per parent (`null` = root), sorted by (order, id). */
  children: ReadonlyMap<ID | null, readonly Page[]>;
}

export interface FlatNode {
  page: Page;
  depth: number; // 0-based
  parentId: ID | null;
  hasChildren: boolean;
  expanded: boolean;
  posInSet: number; // 1-based, among siblings
  setSize: number;
}

const NO_PAGES: readonly Page[] = [];

export function compareSiblings(a: Page, b: Page): number {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * `live` hides archived pages entirely (the sidebar tree); `all` keeps them (cycle checks,
 * trash, deletion). Pages whose parent no longer exists are surfaced at root level instead of
 * disappearing, so a corrupt record can never make data unreachable.
 */
export function buildTreeIndex(pages: Iterable<Page>, scope: 'live' | 'all' = 'all'): TreeIndex {
  const byId = new Map<ID, Page>();
  for (const page of pages) {
    if (scope === 'live' && page.archivedAt !== null) continue;
    byId.set(page.id, page);
  }
  const children = new Map<ID | null, Page[]>();
  for (const page of byId.values()) {
    const parentKey = page.parentId !== null && byId.has(page.parentId) ? page.parentId : null;
    const bucket = children.get(parentKey);
    if (bucket) bucket.push(page);
    else children.set(parentKey, [page]);
  }
  for (const bucket of children.values()) bucket.sort(compareSiblings);
  return { byId, children };
}

export function getChildren(index: TreeIndex, parentId: ID | null): readonly Page[] {
  return index.children.get(parentId) ?? NO_PAGES;
}

/** Ancestors from the root down to the direct parent (excludes the page itself). */
export function getAncestors(index: TreeIndex, id: ID): Page[] {
  const chain: Page[] = [];
  const seen = new Set<ID>([id]);
  let current = index.byId.get(id);
  while (current && current.parentId !== null) {
    const parent = index.byId.get(current.parentId);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    chain.unshift(parent);
    current = parent;
  }
  return chain;
}

/** All descendants in depth-first pre-order (excludes the page itself). */
export function getDescendants(index: TreeIndex, id: ID): Page[] {
  const out: Page[] = [];
  const seen = new Set<ID>([id]);
  const visit = (parentId: ID): void => {
    for (const child of getChildren(index, parentId)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      visit(child.id);
    }
  };
  visit(id);
  return out;
}

/**
 * True when moving `id` under `newParentId` would make a page its own ancestor.
 * Walks up from the target; terminates even on corrupt (already cyclic) data.
 */
export function wouldCreateCycle(index: TreeIndex, id: ID, newParentId: ID | null): boolean {
  if (newParentId === null) return false;
  if (newParentId === id) return true;
  const seen = new Set<ID>();
  let cursor: ID | null = newParentId;
  while (cursor !== null) {
    if (cursor === id) return true;
    if (seen.has(cursor)) return false;
    seen.add(cursor);
    cursor = index.byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

export function flattenVisible(index: TreeIndex, isExpanded: (id: ID) => boolean): FlatNode[] {
  const out: FlatNode[] = [];
  const visit = (parentId: ID | null, depth: number): void => {
    const siblings = getChildren(index, parentId);
    siblings.forEach((page, i) => {
      const kids = getChildren(index, page.id);
      const expanded = kids.length > 0 && isExpanded(page.id);
      out.push({
        page,
        depth,
        parentId,
        hasChildren: kids.length > 0,
        expanded,
        posInSet: i + 1,
        setSize: siblings.length,
      });
      if (expanded) visit(page.id, depth + 1);
    });
  };
  visit(null, 0);
  return out;
}

/**
 * Key that places an item at `position` among `siblings` (which must already exclude the item
 * being placed). Position is clamped to [0, siblings.length].
 */
export function orderForPosition(siblings: readonly Page[], position: number): string {
  const at = Math.max(0, Math.min(siblings.length, position));
  const before = siblings[at - 1]?.order ?? null;
  const after = siblings[at]?.order ?? null;
  return generateKeyBetween(before, after);
}
