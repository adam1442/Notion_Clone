import { create } from 'zustand';
import { persistStore } from './persist';
import { useWorkspace, type WorkspaceKind } from './workspace.store';

/** Shared with the Welcome screen (agent 8) and File ▸ Open Recent. Newest first, pinned entries sort first, max 30. */
export interface RecentWorkspace { path: string; name: string; kind: WorkspaceKind; lastOpened: number; pinned: boolean }
export const MAX_RECENT_WORKSPACES = 30;

interface RecentState {
  items: RecentWorkspace[];
  add(path: string, name: string, kind: WorkspaceKind): void;
  remove(path: string): void;
  togglePin(path: string): void;
  clear(): void;
}

const sortItems = (a: RecentWorkspace[]): RecentWorkspace[] =>
  [...a].sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.lastOpened - x.lastOpened).slice(0, MAX_RECENT_WORKSPACES);

export const useRecentWorkspaces = create<RecentState>((set) => ({
  items: [],
  add: (path, name, kind) =>
    set((s) => {
      const prev = s.items.find((i) => i.path === path);
      return { items: sortItems([{ path, name, kind, lastOpened: Date.now(), pinned: prev?.pinned ?? false }, ...s.items.filter((i) => i.path !== path)]) };
    }),
  remove: (path) => set((s) => ({ items: s.items.filter((i) => i.path !== path) })),
  togglePin: (path) => set((s) => ({ items: sortItems(s.items.map((i) => (i.path === path ? { ...i, pinned: !i.pinned } : i))) })),
  clear: () => set((s) => ({ items: s.items.filter((i) => i.pinned) })),
}));

export function hydrateRecentWorkspaces(): Promise<void> {
  return persistStore<RecentState, RecentWorkspace[]>(
    useRecentWorkspaces,
    'recentWorkspaces',
    (s) => s.items,
    (saved) => ({ items: Array.isArray(saved) ? sortItems(saved.filter((i) => i && typeof i.path === 'string')) : [] }),
  );
}

/** Records every opened workspace (entry file for solutions/projects, root for folders). */
export function installRecentTracker(): () => void {
  return useWorkspace.subscribe((s, prev) => {
    if (s.kind === 'none' || !s.root) return;
    const path = s.entryFile ?? s.root;
    if (s.root === prev.root && s.entryFile === prev.entryFile && s.kind === prev.kind) return;
    useRecentWorkspaces.getState().add(path, s.name || path, s.kind);
  });
}
