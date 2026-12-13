import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { readBoot, writeBoot } from '@/core/lib/bootMirror';
import { createKeyedDebouncer } from '@/core/lib/keyedDebounce';
import { clampSidebarWidth, SIDEBAR_DEFAULT } from '@/core/model/schema';
import type { ID, UiPersisted } from '@/core/model/types';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';
import type { MessageKey, MessageParams } from '@/i18n';

export type ToastTone = 'info' | 'success' | 'danger';

export interface ToastItem {
  id: number;
  key: MessageKey;
  params?: MessageParams;
  tone: ToastTone;
  /** Optional button (e.g. Undo). The callback must not capture React state. */
  action?: { labelKey: MessageKey; run: () => void };
}

interface UiState {
  sidebarOpen: boolean;
  sidebarWidth: number;
  expanded: Record<ID, true>;
  renamingId: ID | null;
  searchOpen: boolean;
  settingsOpen: boolean;
  /** Graph side panel (phase 6A). */
  graphOpen: boolean;
  shortcutsOpen: boolean;
  /** Import / export / backups dialog (phase 5). */
  dataOpen: boolean;
  /** Focus mode hides the sidebar and page chrome (phase 5). Not persisted: a reload returns to normal. */
  focusMode: boolean;
  tourOpen: boolean;
  toasts: ToastItem[];
  /** `n` flips so that repeating the same sentence is still announced by screen readers. */
  announcement: { text: string; n: number };

  hydrate: () => Promise<void>;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  setExpanded: (id: ID, expanded: boolean) => void;
  expandMany: (ids: readonly ID[]) => void;
  setRenaming: (id: ID | null) => void;
  setSearchOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setGraphOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setDataOpen: (open: boolean) => void;
  setFocusMode: (on: boolean) => void;
  setTourOpen: (open: boolean) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: number) => void;
  announce: (text: string) => void;
}

const boot = readBoot();
let toastSeq = 0;

export const useUiStore = create<UiState>()(
  immer((set, get) => ({
    sidebarOpen: boot.sidebarOpen ?? true,
    sidebarWidth: boot.sidebarWidth ?? SIDEBAR_DEFAULT,
    expanded: {},
    renamingId: null,
    searchOpen: false,
    settingsOpen: false,
    graphOpen: false,
    shortcutsOpen: false,
    dataOpen: false,
    focusMode: false,
    tourOpen: false,
    toasts: [],
    announcement: { text: '', n: 0 },

    hydrate: async () => {
      try {
        const raw = await settingsRepo.get(SETTING_KEYS.ui);
        if (typeof raw !== 'object' || raw === null) return;
        const stored = raw as Partial<UiPersisted>;
        set((s) => {
          if (typeof stored.sidebarOpen === 'boolean') s.sidebarOpen = stored.sidebarOpen;
          if (typeof stored.sidebarWidth === 'number') {
            s.sidebarWidth = clampSidebarWidth(stored.sidebarWidth);
          }
          if (Array.isArray(stored.expandedIds)) {
            for (const id of stored.expandedIds) if (typeof id === 'string') s.expanded[id] = true;
          }
        });
        writeBoot({ sidebarOpen: get().sidebarOpen, sidebarWidth: get().sidebarWidth });
      } catch {
        // Defaults are fine when storage is unavailable.
      }
    },

    setSidebarOpen: (open) => {
      set((s) => {
        s.sidebarOpen = open;
      });
      writeBoot({ sidebarOpen: open });
      persistUi();
    },
    toggleSidebar: () => get().setSidebarOpen(!get().sidebarOpen),
    setSidebarWidth: (width) => {
      const next = clampSidebarWidth(width);
      set((s) => {
        s.sidebarWidth = next;
      });
      writeBoot({ sidebarWidth: next });
      persistUi();
    },
    setExpanded: (id, expanded) => {
      set((s) => {
        if (expanded) s.expanded[id] = true;
        else delete s.expanded[id];
      });
      persistUi();
    },
    expandMany: (ids) => {
      set((s) => {
        for (const id of ids) s.expanded[id] = true;
      });
      persistUi();
    },
    setRenaming: (id) =>
      set((s) => {
        s.renamingId = id;
      }),
    setSearchOpen: (open) =>
      set((s) => {
        s.searchOpen = open;
      }),
    setSettingsOpen: (open) =>
      set((s) => {
        s.settingsOpen = open;
      }),
    setGraphOpen: (open) =>
      set((s) => {
        s.graphOpen = open;
      }),
    setShortcutsOpen: (open) =>
      set((s) => {
        s.shortcutsOpen = open;
      }),
    setDataOpen: (open) =>
      set((s) => {
        s.dataOpen = open;
      }),
    setFocusMode: (on) =>
      set((s) => {
        s.focusMode = on;
      }),
    setTourOpen: (open) =>
      set((s) => {
        s.tourOpen = open;
      }),
    pushToast: (toast) =>
      set((s) => {
        toastSeq += 1;
        s.toasts.push({ ...toast, id: toastSeq });
        if (s.toasts.length > 4) s.toasts.shift();
      }),
    dismissToast: (id) =>
      set((s) => {
        s.toasts = s.toasts.filter((t) => t.id !== id);
      }),
    announce: (text) =>
      set((s) => {
        s.announcement = { text, n: s.announcement.n + 1 };
      }),
  })),
);

const uiWriter = createKeyedDebouncer<UiPersisted>(
  300,
  (_key, value) => settingsRepo.set(SETTING_KEYS.ui, value),
  // UI layout state is non-critical: a failed write silently falls back to defaults next load.
  () => {},
);

function persistUi(): void {
  const { sidebarOpen, sidebarWidth, expanded } = useUiStore.getState();
  uiWriter.schedule('ui', { sidebarOpen, sidebarWidth, expandedIds: Object.keys(expanded) });
}

export function flushUi(): Promise<void> {
  return uiWriter.flush();
}
