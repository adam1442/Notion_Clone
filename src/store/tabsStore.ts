import { create } from 'zustand';
import { createTabs, parseTabs, type TabsState } from '@/core/tabs/tabs';

/**
 * Tab state (phase 6B). Persisted in localStorage, not IndexedDB: like the sidebar/feature flags it is a
 * per-device view of the workspace, it has to be readable synchronously before the first route renders, and
 * it should not travel in exports or sync between devices. All transitions are the pure functions in
 * core/tabs; this store only holds the value and writes it through.
 */
const STORAGE_KEY = 'daftar.tabs';

function read(): TabsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return parseTabs(raw ? (JSON.parse(raw) as unknown) : null, '/');
  } catch {
    return createTabs('/');
  }
}

interface TabsStore {
  state: TabsState;
  update: (change: (state: TabsState) => TabsState) => void;
}

export const useTabsStore = create<TabsStore>()((set, get) => ({
  state: read(),
  update: (change) => {
    const next = change(get().state);
    if (next === get().state) return;
    set({ state: next });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: tabs work for this session only */
    }
  },
}));
