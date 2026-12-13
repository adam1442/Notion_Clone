import { create } from 'zustand';
import type { NotificationPayload } from '@/core/reminders/types';
import { settingsRepo } from '@/core/repo/settingsRepo';

/** In-app notification centre. Kept in the `settings` table (small, capped) so it survives reloads. */
const KEY = 'notifications';
const MAX = 100;

export interface InboxNotification extends NotificationPayload {
  read: boolean;
}

interface NotificationState {
  items: InboxNotification[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  add: (payload: NotificationPayload) => void;
  markAllRead: () => void;
  clear: () => void;
}

const save = (items: InboxNotification[]): void => {
  void settingsRepo.set(KEY, items).catch(() => undefined);
};

export const useNotificationStore = create<NotificationState>()((set, get) => ({
  items: [],
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await settingsRepo.get(KEY);
      if (Array.isArray(raw)) {
        const stored = raw.filter(
          (v): v is InboxNotification =>
            typeof v === 'object' && v !== null && typeof (v as { id?: unknown }).id === 'string',
        );
        const known = new Set(get().items.map((i) => i.id));
        set({ items: [...get().items, ...stored.filter((i) => !known.has(i.id))].slice(0, MAX) });
      }
    } catch {
      /* an unreadable inbox starts empty */
    }
    set({ hydrated: true });
  },
  add: (payload) => {
    const items = [{ ...payload, read: false }, ...get().items].slice(0, MAX);
    set({ items });
    save(items);
  },
  markAllRead: () => {
    const items = get().items.map((i) => (i.read ? i : { ...i, read: true }));
    set({ items });
    save(items);
  },
  clear: () => {
    set({ items: [] });
    save([]);
  },
}));
