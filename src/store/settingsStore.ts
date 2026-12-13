import { create } from 'zustand';
import { readBoot, writeBoot } from '@/core/lib/bootMirror';
import { DEFAULT_PREFS, parsePrefs } from '@/core/model/schema';
import type { Prefs } from '@/core/model/types';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';
import { DIRECTION } from '@/i18n';
import { useUiStore } from './uiStore';

export type ResolvedTheme = 'light' | 'dark';

interface SettingsState extends Prefs {
  resolvedTheme: ResolvedTheme;
  hydrated: boolean;
  /** Loads the authoritative copy from IndexedDB (the boot mirror only covers first paint). */
  hydrate: () => Promise<void>;
  /** Optimistic update: applied instantly, persisted after; rolled back with a toast on failure. */
  update: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
}

function systemTheme(): ResolvedTheme {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function resolveTheme(mode: Prefs['theme']): ResolvedTheme {
  return mode === 'system' ? systemTheme() : mode;
}

function pickPrefs(state: Prefs): Prefs {
  const { language, theme, calendar, digits, accent, density, rowOpen } = state;
  return { language, theme, calendar, digits, accent, density, rowOpen };
}

const initialPrefs: Prefs = { ...DEFAULT_PREFS, ...parsePrefs(readBoot()) };

export const useSettingsStore = create<SettingsState>()((set, get) => ({
  ...initialPrefs,
  resolvedTheme: resolveTheme(initialPrefs.theme),
  hydrated: false,

  hydrate: async () => {
    try {
      const stored = parsePrefs(await settingsRepo.get(SETTING_KEYS.prefs));
      const next = { ...pickPrefs(get()), ...stored };
      set({ ...next, resolvedTheme: resolveTheme(next.theme), hydrated: true });
      writeBoot(next);
    } catch {
      // Storage unavailable: keep the boot-mirror/default values and continue.
      set({ hydrated: true });
    }
  },

  update: (key, value) => {
    const previous = pickPrefs(get());
    const next: Prefs = { ...previous, [key]: value };
    set({ ...next, resolvedTheme: resolveTheme(next.theme) });
    writeBoot(next);
    settingsRepo.set(SETTING_KEYS.prefs, next).catch(() => {
      set({ ...previous, resolvedTheme: resolveTheme(previous.theme) });
      writeBoot(previous);
      useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
    });
  },
}));

/** Writes preferences onto <html>. The inline script in index.html does the same pre-paint. */
export function applyToDocument(state: Prefs & { resolvedTheme: ResolvedTheme }): void {
  const root = document.documentElement;
  root.lang = state.language;
  root.dir = DIRECTION[state.language];
  root.dataset['theme'] = state.resolvedTheme;
  root.dataset['accent'] = state.accent;
  root.dataset['density'] = state.density;
}

// Module-level wiring (runs once): keep <html> in sync with the store, and follow the OS
// colour scheme live while the preference is "system".
if (typeof document !== 'undefined') {
  applyToDocument(useSettingsStore.getState());
  useSettingsStore.subscribe(applyToDocument);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const { theme } = useSettingsStore.getState();
    if (theme === 'system') useSettingsStore.setState({ resolvedTheme: systemTheme() });
  });
}
