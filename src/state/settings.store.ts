import { create } from 'zustand';
import { debounce } from '@/core/async';
import { createLogger } from '@/core/log';
import { platformReady } from '@/app/services';
import { registerFlush } from './persist';
import { useWorkspace } from './workspace.store';
import { resolveThemeId, themeTypeOf } from '@/features/themes/active';

const log = createLogger('settings');

export type ThemeName = 'dark' | 'light';
export type Values = Record<string, unknown>;
export const SETTINGS_SCHEMA_VERSION = 2;
const SECRET_KEY = /(password|passwd|secret|token|api[-_]?key|credential)/i;

export interface SettingsState {
  /** Resolved theme (`appearance.theme` = dark | light | system). */
  theme: ThemeName;
  /** Resolved reduce-motion flag (`appearance.reduceMotion`, forced on by Power Save). */
  reduceMotion: boolean;
  /**
   * EFFECTIVE overrides = app layer < workspace layer < Power Save overlay. Every feature reads this map
   * (`values[key] ?? default`), so layering is transparent to agents 2–7.
   */
  values: Values;
  appValues: Values;
  workspaceValues: Values;
  /** Transient (never persisted) overrides applied by Power Save Mode. */
  overlay: Values;
  systemDark: boolean;
  setTheme(t: ThemeName | 'system'): void;
  setReduceMotion(v: boolean): void;
  setValue(key: string, value: unknown, scope?: 'app' | 'workspace'): void;
  resetValue(key: string, scope?: 'app' | 'workspace' | 'both'): void;
  replaceLayer(scope: 'app' | 'workspace', values: Values): void;
  setOverlay(o: Values): void;
}

function derive(s: Pick<SettingsState, 'appValues' | 'workspaceValues' | 'overlay' | 'systemDark'>): Pick<SettingsState, 'values' | 'theme' | 'reduceMotion'> {
  const values = { ...s.appValues, ...s.workspaceValues, ...s.overlay };
  const id = resolveThemeId(values, s.systemDark);
  const theme: ThemeName = themeTypeOf(id) ?? (/light/i.test(id) ? 'light' : 'dark');
  return { values, theme, reduceMotion: values['appearance.reduceMotion'] === true };
}

const initial = { appValues: {} as Values, workspaceValues: {} as Values, overlay: {} as Values, systemDark: true };

export const useSettings = create<SettingsState>((set) => ({
  ...initial,
  ...derive(initial),
  setTheme: (t) => useSettings.getState().setValue('appearance.theme', t),
  setReduceMotion: (v) => useSettings.getState().setValue('appearance.reduceMotion', v),
  setValue: (key, value, scope = 'app') => {
    if (SECRET_KEY.test(key)) { log.warn(`refusing to persist secret-like setting ${key}`); return; }
    set((s) => {
      const layer = scope === 'app' ? 'appValues' : 'workspaceValues';
      const next = { ...s, [layer]: { ...s[layer], [key]: value } };
      return { [layer]: next[layer], ...derive(next) } as Partial<SettingsState>;
    });
  },
  resetValue: (key, scope = 'both') =>
    set((s) => {
      const appValues = { ...s.appValues };
      const workspaceValues = { ...s.workspaceValues };
      if (scope !== 'workspace') delete appValues[key];
      if (scope !== 'app') delete workspaceValues[key];
      return { appValues, workspaceValues, ...derive({ ...s, appValues, workspaceValues }) };
    }),
  replaceLayer: (scope, values) =>
    set((s) => {
      const next = { ...s, ...(scope === 'app' ? { appValues: values } : { workspaceValues: values }) };
      return { ...(scope === 'app' ? { appValues: values } : { workspaceValues: values }), ...derive(next) };
    }),
  setOverlay: (overlay) => set((s) => ({ overlay, ...derive({ ...s, overlay }) })),
}));

/** Recomputes the resolved theme type after the theme registry changed. */
export function refreshResolvedTheme(): void {
  useSettings.setState((s) => derive(s));
}

/** Schema migrations: version N → N+1. `raw` may be the legacy v1 shape `{theme, reduceMotion, values}`. */
export function migrateSettings(raw: unknown): Values {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as { schemaVersion?: number; values?: Values; theme?: string; reduceMotion?: boolean };
  let version = typeof r.schemaVersion === 'number' ? r.schemaVersion : 1;
  const values: Values = r.values && typeof r.values === 'object' ? { ...r.values } : {};
  if (version < 2) {
    if (r.theme === 'light' || r.theme === 'dark') values['appearance.theme'] = r.theme;
    if (r.reduceMotion) values['appearance.reduceMotion'] = true;
    version = 2;
  }
  for (const k of Object.keys(values)) if (SECRET_KEY.test(k)) delete values[k];
  return values;
}

const wsKey = (root: string): string => `settings.ws:${root}`;

/** Loads both layers and persists changes (debounced 500 ms, flushed on hide/unload). */
export async function hydrateSettings(): Promise<void> {
  const p = await platformReady;
  try {
    const raw = await p.store.get<unknown>('settings');
    if (raw !== undefined) useSettings.getState().replaceLayer('app', migrateSettings(raw));
  } catch (err) {
    log.warn('could not load settings', err);
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (): void => useSettings.setState((s) => ({ systemDark: mq.matches, ...derive({ ...s, systemDark: mq.matches }) }));
    apply();
    mq.addEventListener('change', apply);
  }

  let lastApp = useSettings.getState().appValues;
  let lastWs = useSettings.getState().workspaceValues;
  let wsRoot: string | undefined;
  const saveApp = debounce(() => void p.store.set('settings', { schemaVersion: SETTINGS_SCHEMA_VERSION, values: useSettings.getState().appValues }), 500);
  const saveWs = debounce(() => {
    if (!wsRoot) return;
    const v = useSettings.getState().workspaceValues;
    void (Object.keys(v).length ? p.store.set(wsKey(wsRoot), { schemaVersion: SETTINGS_SCHEMA_VERSION, values: v }) : p.store.delete(wsKey(wsRoot)));
  }, 500);
  registerFlush(() => { saveApp.flush(); saveWs.flush(); });
  useSettings.subscribe((s) => {
    if (s.appValues !== lastApp) { lastApp = s.appValues; saveApp(); }
    if (s.workspaceValues !== lastWs) { lastWs = s.workspaceValues; saveWs(); }
  });

  const loadWorkspace = async (root: string | undefined): Promise<void> => {
    saveWs.flush();
    wsRoot = root;
    let values: Values = {};
    if (root) {
      try { values = migrateSettings(await p.store.get<unknown>(wsKey(root))); } catch { values = {}; }
    }
    lastWs = values;
    useSettings.getState().replaceLayer('workspace', values);
  };
  await loadWorkspace(useWorkspace.getState().root);
  useWorkspace.subscribe((s, prev) => { if (s.root !== prev.root) void loadWorkspace(s.root); });
}
