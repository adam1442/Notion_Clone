import type { Page } from '@/core/model/types';
import { buildTreeIndex, type TreeIndex } from '@/core/lib/tree';
import { trashRoots } from '@/core/lib/pageOps';
import { useWorkspaceStore } from './workspaceStore';

/**
 * Derived tree views, memoised on the identity of the `pages` record (immer gives a new
 * identity on every change, structural sharing otherwise). Every component that needs the
 * tree shares one index per state version instead of rebuilding it.
 */
let lastPages: unknown = null;
let live: TreeIndex | null = null;
let all: TreeIndex | null = null;
let sidebar: TreeIndex | null = null;

function reset(pages: unknown): void {
  if (pages !== lastPages) {
    lastPages = pages;
    live = null;
    all = null;
    sidebar = null;
  }
}

export function selectLiveIndex(pages: Record<string, Page>): TreeIndex {
  reset(pages);
  live ??= buildTreeIndex(Object.values(pages), 'live');
  return live;
}

export function selectAllIndex(pages: Record<string, Page>): TreeIndex {
  reset(pages);
  all ??= buildTreeIndex(Object.values(pages), 'all');
  return all;
}

/**
 * Sidebar tree: like `live`, but database *rows* are hidden (they are reached through their
 * database, not as hundreds of sidebar entries). Rows stay in the other indexes, so duplicate,
 * archive, delete and breadcrumbs keep treating them as ordinary pages.
 */
export function selectSidebarIndex(pages: Record<string, Page>): TreeIndex {
  reset(pages);
  sidebar ??= buildTreeIndex(
    Object.values(pages).filter(
      (p) => p.parentId === null || pages[p.parentId]?.kind !== 'database',
    ),
    'live',
  );
  return sidebar;
}

/** Live (non-archived) rows of a database in manual order. */
export function selectLiveRows(pages: Record<string, Page>, databaseId: string): readonly Page[] {
  return selectLiveIndex(pages).children.get(databaseId) ?? [];
}

/** Rows including archived ones: schema changes must also migrate rows sitting in the Trash. */
export function selectAllRows(pages: Record<string, Page>, databaseId: string): readonly Page[] {
  return selectAllIndex(pages).children.get(databaseId) ?? [];
}

export const useSidebarIndex = (): TreeIndex =>
  useWorkspaceStore((s) => selectSidebarIndex(s.pages));
export const useLiveIndex = (): TreeIndex => useWorkspaceStore((s) => selectLiveIndex(s.pages));
export const useAllIndex = (): TreeIndex => useWorkspaceStore((s) => selectAllIndex(s.pages));

export function selectTrash(pages: Record<string, Page>): Page[] {
  return trashRoots(selectAllIndex(pages));
}
