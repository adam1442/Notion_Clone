import { trackFn } from '@/core/registrationScope';
import { exportKeymap, useKeymap } from '@/actions/keymap/keymap';
import { useSettings, SETTINGS_SCHEMA_VERSION } from '@/state/settings.store';
import { getDefinition, listDefinitions } from './registry';
import { pathKey, type SettingDefinition } from './types';

/** Validates/clamps a raw stored value against its definition; falls back to the default. */
export function coerce(def: SettingDefinition, raw: unknown): unknown {
  if (raw === undefined) return def.default;
  switch (def.type) {
    case 'boolean':
      return typeof raw === 'boolean' ? raw : def.default;
    case 'number': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return def.default;
      return Math.min(def.max ?? raw, Math.max(def.min ?? raw, raw));
    }
    case 'enum':
      return typeof raw === 'string' && (!def.enum || def.enum.includes(raw)) ? raw : def.default;
    case 'string[]':
      return Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? raw : def.default;
    case 'custom':
      return raw;
    default:
      return typeof raw === 'string' ? raw : def.default;
  }
}

/** Typed read (default < app < workspace < power-save overlay). Safe outside React. */
export function getSetting<T = unknown>(key: string): T {
  const def = getDefinition(key);
  const raw = useSettings.getState().values[key];
  return (def ? coerce(def, raw) : raw) as T;
}

/** Selector-based hook: re-renders only when this key changes. */
export function useSetting<T = unknown>(key: string): T {
  const raw = useSettings((s) => s.values[key]);
  const def = getDefinition(key);
  return (def ? coerce(def, raw) : raw) as T;
}

/** Fires when the effective value of `key` changes. Returns an unsubscribe function. */
export function onDidChange(key: string, cb: (value: unknown, previous: unknown) => void): () => void {
  return trackFn(
    useSettings.subscribe((s, prev) => {
      if (s.values[key] !== prev.values[key]) cb(getSetting(key), prev.values[key]);
    }),
  );
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Returns an error message when the value is rejected. */
export function setSetting(key: string, value: unknown, scope: 'app' | 'workspace' = 'app'): string | null {
  const def = getDefinition(key);
  if (def) {
    const err = def.validate?.(value) ?? null;
    if (err) return err;
    if (scope === 'app' && same(value, def.default)) {
      useSettings.getState().resetValue(key, 'app');
      return null;
    }
  }
  useSettings.getState().setValue(key, value, scope);
  return null;
}

export const resetSetting = (key: string): void => useSettings.getState().resetValue(key, 'both');

export function isModified(key: string): boolean {
  const s = useSettings.getState();
  return key in s.appValues || key in s.workspaceValues;
}

export function resetCategory(path: readonly string[]): void {
  const prefix = pathKey(path);
  for (const d of listDefinitions()) {
    const id = pathKey(d.category);
    if (id === prefix || id.startsWith(`${prefix} ▸ `)) resetSetting(d.key);
  }
}

export function resetAllSettings(): void {
  const s = useSettings.getState();
  s.replaceLayer('app', {});
  s.replaceLayer('workspace', {});
}

export interface ExportedSettings { kind: 'kekenik-settings'; schemaVersion: number; values: Record<string, unknown>; keymap: ReturnType<typeof exportKeymap> }

export function exportSettings(): string {
  const out: ExportedSettings = { kind: 'kekenik-settings', schemaVersion: SETTINGS_SCHEMA_VERSION, values: useSettings.getState().appValues, keymap: exportKeymap() };
  return JSON.stringify(out, null, 2);
}

/** Imports known keys only (unknown/invalid ones are reported). */
export function importSettings(text: string): { applied: number; skipped: string[] } {
  const skipped: string[] = [];
  let applied = 0;
  const parsed = JSON.parse(text) as Partial<ExportedSettings>;
  if (!parsed || parsed.kind !== 'kekenik-settings' || typeof parsed.values !== 'object' || !parsed.values) throw new Error('Not a Kekenik settings file');
  for (const [k, v] of Object.entries(parsed.values)) {
    const def = getDefinition(k);
    if (!def || coerce(def, v) !== v && !same(coerce(def, v), v)) { skipped.push(k); continue; }
    if (setSetting(k, v) === null) applied++;
    else skipped.push(k);
  }
  if (parsed.keymap && parsed.keymap.version === 1) useKeymap.getState().importFile(parsed.keymap);
  return { applied, skipped };
}
