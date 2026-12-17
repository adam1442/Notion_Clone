import { useSettings, type Values } from '@/state/settings.store';
import { ownedKeys, writeLayer } from './config';
import { CATEGORY_IDS, SETTING_KEYS as K, type CategoryId, type StyleOverrides, type StylePatch } from './types';

export interface Preset { id: string; name: string; description: string; values: Values; builtin: boolean }
export interface UserPreset { id: string; name: string; values: Values }

const colors = (dark: Partial<Record<CategoryId, string>>, light: Partial<Record<CategoryId, string>>): StyleOverrides => {
  const out: StyleOverrides = {};
  for (const id of CATEGORY_IDS) {
    const p: StylePatch = {};
    if (dark[id]) p.dark = { underline: dark[id] };
    if (light[id]) p.light = { underline: light[id] };
    if (p.dark || p.light) out[id] = p;
  }
  return out;
};
const merge = (a: StyleOverrides, b: StyleOverrides): StyleOverrides => {
  const out: StyleOverrides = { ...a };
  for (const id of CATEGORY_IDS) if (b[id]) out[id] = { ...(out[id] ?? {}), ...b[id], dark: { ...out[id]?.dark, ...b[id]?.dark }, light: { ...out[id]?.light, ...b[id]?.light } };
  return out;
};

const allCats = (patch: StylePatch): StyleOverrides => Object.fromEntries(CATEGORY_IDS.map((id) => [id, patch])) as StyleOverrides;
const textColor = (c: string): StylePatch => ({ underline: 'none', dark: { text: c }, light: { text: c } });

export const BUILTIN_PRESETS: readonly Preset[] = [
  { id: 'rider', name: 'Rider-like (default)', description: 'Wavy squiggles for errors/warnings/suggestions, dotted hints, faded unused code, struck-through deprecated members.', values: {}, builtin: true },
  {
    id: 'vscode', name: 'VS Code-like', description: 'VS Code colors: red errors, yellow warnings, blue info; overview marks everywhere.', builtin: true,
    values: { [K.styles]: colors({ error: '#F14C4C', warning: '#CCA700', info: '#3794FF', hint: '#EEEEEE' }, { error: '#E51400', warning: '#BF8803', info: '#1A85FF', hint: '#6C6C6C' }) },
  },
  {
    id: 'vs', name: 'Visual Studio-like', description: 'Red error squiggles, green warning squiggles, dotted gray suggestions.', builtin: true,
    values: { [K.styles]: merge(colors({ error: '#F44747', warning: '#4EC94E', info: '#9DA0A6' }, { error: '#E51400', warning: '#00A33C', info: '#808080' }), { info: { underline: 'dotted', thickness: 2 } }) },
  },
  { id: 'minimal', name: 'Minimal (colors only)', description: 'No underlines at all — errors, warnings and suggestions only recolor the text.', builtin: true, values: { [K.styles]: merge(merge({ error: textColor('#F75464'), warning: textColor('#E1A33D'), info: textColor('#56A8F5') }, { hint: { underline: 'none' } }), {}) } },
  {
    id: 'quiet', name: 'Quiet (errors only)', description: 'Only errors are shown; everything else is filtered out by the pipeline.', builtin: true,
    values: { [K.styles]: { warning: { show: false }, info: { show: false }, hint: { show: false }, unnecessary: { show: false }, deprecated: { show: false } } },
  },
  {
    id: 'none', name: 'No diagnostics decorations', description: 'Master switch off: no squiggles, no fading, no strikethrough, no overview or minimap marks.', builtin: true,
    values: { [K.squiggles]: false, [K.showUnused]: false, [K.showDeprecated]: false, [K.styles]: allCats({ overview: false, minimap: false }) },
  },
];

/** Presets own every diagnostics setting except the user preset list itself. */
export function applyValues(values: Values): void {
  for (const key of ownedKeys()) writeLayer(key, undefined, 'app');
  for (const [k, v] of Object.entries(values)) if (ownedKeys().includes(k)) writeLayer(k, v, 'app');
}

export const resetAllDiagnosticsSettings = (): void => applyValues({});

export function currentValues(): Values {
  const app = useSettings.getState().appValues;
  const out: Values = {};
  for (const k of ownedKeys()) if (k in app) out[k] = app[k];
  return out;
}

export function userPresets(): UserPreset[] {
  const raw = useSettings.getState().appValues[K.userPresets];
  return Array.isArray(raw) ? (raw as UserPreset[]).filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.values && typeof p.values === 'object') : [];
}
export const saveUserPreset = (name: string): void => writeLayer(K.userPresets, [...userPresets().filter((p) => p.name !== name), { id: `user:${name}`, name, values: currentValues() }]);
export const deleteUserPreset = (id: string): void => writeLayer(K.userPresets, userPresets().filter((p) => p.id !== id));

export const exportDiagnosticsJson = (): string => JSON.stringify({ kind: 'kekenik-diagnostics-appearance', version: 1, values: currentValues() }, null, 2);

export function importDiagnosticsJson(text: string): number {
  const p = JSON.parse(text) as { kind?: string; values?: Values };
  if (!p || p.kind !== 'kekenik-diagnostics-appearance' || !p.values || typeof p.values !== 'object') throw new Error('Not a Kekenik diagnostics appearance file');
  const keys = ownedKeys();
  const values: Values = {};
  for (const [k, v] of Object.entries(p.values)) if (keys.includes(k)) values[k] = v;
  applyValues(values);
  return Object.keys(values).length;
}
