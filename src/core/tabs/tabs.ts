/**
 * Pure tab model (phase 6B). A tab is a *browsing context*: a list of visited paths with a cursor, so
 * every tab has its own back/forward history (Alt+Left/Right). The router location is the source of truth
 * for the ACTIVE tab; `visit` mirrors router navigation into the model, and the shell navigates the router
 * when the model changes the active entry (activate / back / forward / close). All functions are immutable.
 *
 * Split view lives on the tab (`split`): the primary pane is whatever the router shows, the secondary
 * pane shows a page path of its own. Keeping it per tab means switching tabs also switches layouts.
 */

export type PaneFocus = 'primary' | 'secondary';

export interface SplitState {
  /** Path shown in the secondary pane, e.g. `/p/abc`. */
  path: string;
  focus: PaneFocus;
}

export interface Tab {
  id: string;
  /** Visited paths, oldest first. */
  entries: string[];
  /** Cursor into `entries`. */
  index: number;
  pinned: boolean;
  split: SplitState | null;
}

export interface TabsState {
  tabs: Tab[];
  activeId: string;
}

export const MAX_HISTORY = 50;
export const HOME_PATH = '/';

let counter = 0;
/** Ids only need to be unique within one device's tab list; they are never exported. */
export function newTabId(): string {
  counter += 1;
  return `t${Date.now().toString(36)}${counter.toString(36)}`;
}

export function makeTab(path: string, id: string = newTabId()): Tab {
  return { id, entries: [path], index: 0, pinned: false, split: null };
}

export function createTabs(path: string, id: string = newTabId()): TabsState {
  return { tabs: [makeTab(path, id)], activeId: id };
}

export function currentPath(tab: Tab): string {
  return tab.entries[tab.index] ?? HOME_PATH;
}

export function activeTab(state: TabsState): Tab {
  const found = state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0];
  // `tabs` is never empty (every operation keeps one tab), so the fallback only satisfies the type checker.
  return found ?? makeTab(HOME_PATH, state.activeId);
}

/** `/p/<id>` -> id; any other path (home, My Day) -> null. */
export function pageIdOfPath(path: string): string | null {
  const match = /^\/p\/([^/?#]+)/.exec(path);
  return match?.[1] ?? null;
}

function mapTab(state: TabsState, id: string, change: (tab: Tab) => Tab): TabsState {
  return { ...state, tabs: state.tabs.map((tab) => (tab.id === id ? change(tab) : tab)) };
}

/** Pinned tabs always come first; the sort is stable so relative order is preserved. */
function pinnedFirst(tabs: Tab[]): Tab[] {
  return [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)];
}

export function openTab(
  state: TabsState,
  path: string,
  options: { activate?: boolean; id?: string } = {},
): TabsState {
  const tab = makeTab(path, options.id);
  const activeIndex = state.tabs.findIndex((t) => t.id === state.activeId);
  const tabs = [...state.tabs];
  tabs.splice(activeIndex + 1, 0, tab);
  return {
    tabs: pinnedFirst(tabs),
    activeId: options.activate === false ? state.activeId : tab.id,
  };
}

export function activate(state: TabsState, id: string): TabsState {
  return state.tabs.some((tab) => tab.id === id) ? { ...state, activeId: id } : state;
}

export function closeTab(state: TabsState, id: string): TabsState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return state;
  if (state.tabs.length === 1) {
    // The last tab is never removed: it goes back to Home so there is always somewhere to be.
    return createTabs(HOME_PATH);
  }
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (state.activeId !== id) return { ...state, tabs };
  const next = tabs[Math.min(index, tabs.length - 1)] ?? tabs[0];
  return { tabs, activeId: (next ?? makeTab(HOME_PATH)).id };
}

export function closeOthers(state: TabsState, id: string): TabsState {
  const keep = state.tabs.filter((tab) => tab.id === id || tab.pinned);
  return keep.some((tab) => tab.id === id) ? { tabs: keep, activeId: id } : state;
}

/** Records a navigation in the active tab. Re-visiting the current entry changes nothing. */
export function visit(state: TabsState, path: string): TabsState {
  if (currentPath(activeTab(state)) === path) return state;
  return mapTab(state, state.activeId, (tab) => {
    if (currentPath(tab) === path) return tab;
    const kept = tab.entries.slice(0, tab.index + 1);
    kept.push(path);
    const entries = kept.slice(-MAX_HISTORY);
    return { ...tab, entries, index: entries.length - 1 };
  });
}

export function canGoBack(tab: Tab): boolean {
  return tab.index > 0;
}

export function canGoForward(tab: Tab): boolean {
  return tab.index < tab.entries.length - 1;
}

export function back(state: TabsState): TabsState {
  return mapTab(state, state.activeId, (tab) => (canGoBack(tab) ? { ...tab, index: tab.index - 1 } : tab));
}

export function forward(state: TabsState): TabsState {
  return mapTab(state, state.activeId, (tab) =>
    canGoForward(tab) ? { ...tab, index: tab.index + 1 } : tab,
  );
}

export function setPinned(state: TabsState, id: string, pinned: boolean): TabsState {
  const next = mapTab(state, id, (tab) => ({ ...tab, pinned }));
  return { ...next, tabs: pinnedFirst(next.tabs) };
}

/** Reorders; the result is re-grouped so a pinned tab can never end up after an unpinned one. */
export function moveTab(state: TabsState, fromIndex: number, toIndex: number): TabsState {
  const tabs = [...state.tabs];
  const [moved] = tabs.splice(fromIndex, 1);
  if (!moved) return state;
  tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, moved);
  return { ...state, tabs: pinnedFirst(tabs) };
}

export function cycle(state: TabsState, direction: 1 | -1): TabsState {
  const count = state.tabs.length;
  if (count < 2) return state;
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId);
  const next = state.tabs[(index + direction + count) % count];
  return next ? { ...state, activeId: next.id } : state;
}

export function setSplit(state: TabsState, id: string, path: string | null): TabsState {
  return mapTab(state, id, (tab) => ({
    ...tab,
    split: path === null ? null : { path, focus: 'secondary' },
  }));
}

export function setSplitFocus(state: TabsState, id: string, focus: PaneFocus): TabsState {
  return mapTab(state, id, (tab) => (tab.split ? { ...tab, split: { ...tab.split, focus } } : tab));
}

/** Drops history entries (and split panes) that point at pages which no longer exist. */
export function pruneMissing(state: TabsState, exists: (path: string) => boolean): TabsState {
  const tabs = state.tabs.map((tab) => {
    const entries: string[] = [];
    let index = 0;
    tab.entries.forEach((entry, i) => {
      if (!exists(entry)) return;
      entries.push(entry);
      if (i <= tab.index) index = entries.length - 1;
    });
    const split = tab.split && exists(tab.split.path) ? tab.split : null;
    if (entries.length === 0) return { ...tab, entries: [HOME_PATH], index: 0, split };
    return { ...tab, entries, index, split };
  });
  return { ...state, tabs };
}

/** Tolerant parser for the persisted shape (localStorage may hold anything). */
export function parseTabs(raw: unknown, fallbackPath: string): TabsState {
  const fallback = createTabs(fallbackPath);
  if (typeof raw !== 'object' || raw === null) return fallback;
  const source = raw as { tabs?: unknown; activeId?: unknown };
  if (!Array.isArray(source.tabs)) return fallback;
  const tabs: Tab[] = [];
  const ids = new Set<string>();
  for (const value of source.tabs) {
    if (typeof value !== 'object' || value === null) continue;
    const t = value as Record<string, unknown>;
    const id = t['id'];
    const entries = t['entries'];
    if (typeof id !== 'string' || ids.has(id) || !Array.isArray(entries)) continue;
    const paths = entries.filter((e): e is string => typeof e === 'string' && e.startsWith('/'));
    if (paths.length === 0) continue;
    const rawIndex = typeof t['index'] === 'number' ? t['index'] : paths.length - 1;
    const split = t['split'];
    const splitPath =
      typeof split === 'object' && split !== null ? (split as { path?: unknown }).path : undefined;
    ids.add(id);
    tabs.push({
      id,
      entries: paths.slice(-MAX_HISTORY),
      index: Math.max(0, Math.min(Math.trunc(rawIndex), Math.min(paths.length, MAX_HISTORY) - 1)),
      pinned: t['pinned'] === true,
      split:
        typeof splitPath === 'string' && splitPath.startsWith('/')
          ? { path: splitPath, focus: 'primary' }
          : null,
    });
  }
  if (tabs.length === 0) return fallback;
  const activeId =
    typeof source.activeId === 'string' && ids.has(source.activeId) ? source.activeId : (tabs[0]?.id ?? '');
  return { tabs: pinnedFirst(tabs), activeId };
}
