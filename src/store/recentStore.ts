import { create } from 'zustand';
import type { ID } from '@/core/model/types';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';

const MAX_RECENT = 8;

/** Most-recently opened pages, newest first; shown by the command palette when the query is empty. */
interface RecentState {
  ids: ID[];
  hydrate: () => Promise<void>;
  visit: (id: ID) => void;
  forget: (id: ID) => void;
}

export const useRecentStore = create<RecentState>()((set, get) => ({
  ids: [],
  hydrate: async () => {
    try {
      const raw = await settingsRepo.get(SETTING_KEYS.recent);
      if (Array.isArray(raw)) {
        const stored = raw.filter((v): v is ID => typeof v === 'string').slice(0, MAX_RECENT);
        // Anything visited before hydration finished stays in front.
        set({ ids: [...get().ids, ...stored.filter((id) => !get().ids.includes(id))].slice(0, MAX_RECENT) });
      }
    } catch {
      // Recents are a convenience; a read failure just starts the list empty.
    }
  },
  visit: (id) => {
    const ids = [id, ...get().ids.filter((existing) => existing !== id)].slice(0, MAX_RECENT);
    set({ ids });
    void settingsRepo.set(SETTING_KEYS.recent, ids).catch(() => undefined);
  },
  forget: (id) => set({ ids: get().ids.filter((existing) => existing !== id) }),
}));
