import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';

/**
 * Editor groups / tabs state (pure, no Monaco). Layout is a binary tree: leaves are groups, splits carry the
 * ratio of the first child. At most MAX_GROUPS leaves are visible.
 */
export const MAX_GROUPS = 4;
export const CLOSED_STACK_LIMIT = 20;

export interface TabModel {
  path: string;
  pinned: boolean;
}
export interface GroupModel {
  id: number;
  tabs: TabModel[];
  active: string | null;
}
export type SplitDir = 'row' | 'column';
export type LayoutNode =
  | { kind: 'leaf'; groupId: number }
  | { kind: 'split'; id: number; dir: SplitDir; ratio: number; a: LayoutNode; b: LayoutNode };

export interface GroupsState {
  groups: Record<number, GroupModel>;
  layout: LayoutNode;
  focused: number;
  /** Most-recently-used paths, newest first (for Ctrl+Tab switchers). */
  mru: string[];
  closed: string[];
  nextId: number;
}

const same = (a: string, b: string): boolean => normalizeKey(a) === normalizeKey(b);

export const useGroups = create<GroupsState>(() => ({
  groups: { 1: { id: 1, tabs: [], active: null } },
  layout: { kind: 'leaf', groupId: 1 },
  focused: 1,
  mru: [],
  closed: [],
  nextId: 2,
}));

const get = useGroups.getState;
const set = useGroups.setState;

export function leaves(node: LayoutNode): number[] {
  return node.kind === 'leaf' ? [node.groupId] : [...leaves(node.a), ...leaves(node.b)];
}

function replaceLeaf(node: LayoutNode, groupId: number, make: (leaf: LayoutNode) => LayoutNode): LayoutNode {
  if (node.kind === 'leaf') return node.groupId === groupId ? make(node) : node;
  return { ...node, a: replaceLeaf(node.a, groupId, make), b: replaceLeaf(node.b, groupId, make) };
}

function removeLeaf(node: LayoutNode, groupId: number): LayoutNode | null {
  if (node.kind === 'leaf') return node.groupId === groupId ? null : node;
  const a = removeLeaf(node.a, groupId);
  const b = removeLeaf(node.b, groupId);
  if (!a) return b;
  if (!b) return a;
  return { ...node, a, b };
}

function sortPinned(tabs: TabModel[]): TabModel[] {
  return [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
}

function touchMru(mru: string[], path: string): string[] {
  return [path, ...mru.filter((p) => !same(p, path))].slice(0, 200);
}

export function findTabGroups(path: string): number[] {
  return Object.values(get().groups).filter((g) => g.tabs.some((t) => same(t.path, path))).map((g) => g.id);
}

export function isPathOpen(path: string): boolean {
  return findTabGroups(path).length > 0;
}

export function allOpenPaths(): string[] {
  const seen = new Map<string, string>();
  for (const g of Object.values(get().groups)) for (const t of g.tabs) seen.set(normalizeKey(t.path), t.path);
  return Array.from(seen.values());
}

export const groupsActions = {
  focusGroup(id: number): void {
    const g = get().groups[id];
    if (!g || get().focused === id) return;
    set((s) => ({ focused: id, mru: g.active ? touchMru(s.mru, g.active) : s.mru }));
  },

  /** Adds (or activates) a tab. Returns the group that now shows it. */
  openTab(path: string, opts: { groupId?: number; pin?: boolean; activate?: boolean; index?: number } = {}): number {
    const st = get();
    const target = opts.groupId && st.groups[opts.groupId] ? opts.groupId : st.focused;
    const activate = opts.activate !== false;
    let gid = target;
    if (!st.groups[target].tabs.some((t) => same(t.path, path))) {
      const elsewhere = opts.groupId ? undefined : findTabGroups(path)[0];
      if (elsewhere) gid = elsewhere;
    }
    set((s) => {
      const g = s.groups[gid];
      let tabs = g.tabs;
      const existing = tabs.find((t) => same(t.path, path));
      if (existing) {
        if (opts.pin !== undefined && existing.pinned !== opts.pin) tabs = sortPinned(tabs.map((t) => (t === existing ? { ...t, pinned: !!opts.pin } : t)));
      } else {
        const at = opts.index ?? (g.active ? tabs.findIndex((t) => t.path === g.active) + 1 : tabs.length);
        const firstUnpinned = tabs.findIndex((t) => !t.pinned);
        const min = opts.pin ? 0 : firstUnpinned < 0 ? tabs.length : firstUnpinned;
        const next = [...tabs];
        next.splice(Math.max(min, Math.min(at, tabs.length)), 0, { path, pinned: !!opts.pin });
        tabs = sortPinned(next);
      }
      const actual = existing?.path ?? path;
      return {
        groups: { ...s.groups, [gid]: { ...g, tabs, active: activate ? actual : g.active ?? actual } },
        focused: activate ? gid : s.focused,
        mru: activate ? touchMru(s.mru, actual) : s.mru,
      };
    });
    return gid;
  },

  activateTab(groupId: number, path: string): void {
    set((s) => {
      const g = s.groups[groupId];
      if (!g || !g.tabs.some((t) => t.path === path)) return s;
      return { groups: { ...s.groups, [groupId]: { ...g, active: path } }, focused: groupId, mru: touchMru(s.mru, path) };
    });
  },

  /** Removes a tab; picks the next active tab by MRU. Empty extra groups are collapsed. */
  closeTab(groupId: number, path: string): void {
    set((s) => {
      const g = s.groups[groupId];
      if (!g) return s;
      const tabs = g.tabs.filter((t) => t.path !== path);
      if (tabs.length === g.tabs.length) return s;
      let active = g.active;
      if (active === path) {
        const idx = g.tabs.findIndex((t) => t.path === path);
        const byMru = s.mru.find((p) => p !== path && tabs.some((t) => t.path === p));
        active = byMru ?? tabs[Math.min(idx, tabs.length - 1)]?.path ?? null;
      }
      const closed = [path, ...s.closed.filter((p) => !same(p, path))].slice(0, CLOSED_STACK_LIMIT);
      const groups = { ...s.groups, [groupId]: { ...g, tabs, active } };
      if (tabs.length === 0 && Object.keys(groups).length > 1) {
        delete groups[groupId];
        const layout = removeLeaf(s.layout, groupId) ?? s.layout;
        const ids = leaves(layout);
        const focused = s.focused === groupId ? ids[0] : s.focused;
        return { groups, layout, focused, closed };
      }
      return { groups, closed, mru: active ? touchMru(s.mru, active) : s.mru };
    });
  },

  /** Moves a tab between/within groups (drag & drop). */
  moveTab(fromGroup: number, toGroup: number, path: string, index: number): void {
    const st = get();
    const from = st.groups[fromGroup];
    const tab = from?.tabs.find((t) => t.path === path);
    if (!from || !tab || !st.groups[toGroup]) return;
    if (fromGroup === toGroup) {
      set((s) => {
        const g = s.groups[toGroup];
        const without = g.tabs.filter((t) => t !== tab);
        const at = index > g.tabs.indexOf(tab) ? index - 1 : index;
        without.splice(Math.max(0, at), 0, tab);
        return { groups: { ...s.groups, [toGroup]: { ...g, tabs: sortPinned(without) } } };
      });
      return;
    }
    groupsActions.openTab(path, { groupId: toGroup, index, pin: tab.pinned });
    // closeTab would push to the "recently closed" stack; moving is not closing.
    const closedBefore = get().closed;
    groupsActions.closeTab(fromGroup, path);
    set({ closed: closedBefore });
  },

  setPinned(groupId: number, path: string, pinned: boolean): void {
    set((s) => {
      const g = s.groups[groupId];
      if (!g) return s;
      return { groups: { ...s.groups, [groupId]: { ...g, tabs: sortPinned(g.tabs.map((t) => (t.path === path ? { ...t, pinned } : t))) } } };
    });
  },

  /** Splits `groupId`; the active tab (or `path`) is shown in the new group too. Returns the new group id or null. */
  split(groupId: number, dir: SplitDir, path?: string): number | null {
    const st = get();
    if (leaves(st.layout).length >= MAX_GROUPS || !st.groups[groupId]) return null;
    const id = st.nextId;
    const shown = path ?? st.groups[groupId].active;
    set((s) => ({
      nextId: s.nextId + 2,
      groups: { ...s.groups, [id]: { id, tabs: shown ? [{ path: shown, pinned: false }] : [], active: shown } },
      layout: replaceLeaf(s.layout, groupId, (leaf) => ({ kind: 'split', id: id + 1, dir, ratio: 0.5, a: leaf, b: { kind: 'leaf', groupId: id } })),
      focused: id,
      mru: shown ? touchMru(s.mru, shown) : s.mru,
    }));
    return id;
  },

  setRatio(splitId: number, ratio: number): void {
    const r = Math.min(0.85, Math.max(0.15, ratio));
    const walk = (n: LayoutNode): LayoutNode => (n.kind === 'leaf' ? n : n.id === splitId ? { ...n, ratio: r } : { ...n, a: walk(n.a), b: walk(n.b) });
    set((s) => ({ layout: walk(s.layout) }));
  },

  popClosed(): string | undefined {
    const [first, ...rest] = get().closed;
    if (first) set({ closed: rest });
    return first;
  },

  /** Re-key tabs after a file rename/move. */
  renamePath(oldPath: string, newPath: string): void {
    set((s) => {
      const groups: Record<number, GroupModel> = {};
      for (const g of Object.values(s.groups)) {
        groups[g.id] = {
          ...g,
          tabs: g.tabs.map((t) => (same(t.path, oldPath) ? { ...t, path: newPath } : t)),
          active: g.active && same(g.active, oldPath) ? newPath : g.active,
        };
      }
      return { groups, mru: s.mru.map((p) => (same(p, oldPath) ? newPath : p)) };
    });
  },

  replaceAll(groups: Record<number, GroupModel>, layout: LayoutNode, focused: number, closed: string[]): void {
    const maxId = Math.max(...Object.keys(groups).map(Number), 1);
    set({ groups, layout, focused, closed, nextId: maxId * 2 + 4, mru: Object.values(groups).flatMap((g) => (g.active ? [g.active] : [])) });
  },
};

export function getMruList(): string[] {
  const open = new Set(allOpenPaths().map(normalizeKey));
  return get().mru.filter((p) => open.has(normalizeKey(p)));
}
