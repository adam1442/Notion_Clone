import { useMemo } from 'react';
import { useSettings, type Values } from '@/state/settings.store';
import {
  CATEGORY_IDS, COLOR_KEYS, DEFAULT_STYLES, SETTING_KEYS as K, SOURCE_KEYS, UNDERLINE_STYLES,
  type CategoryId, type CategoryStyle, type GroupRule, type HighlightLevel, type InlineCfg, type InlineMode, type LightbulbMode, type Masters, type Override,
  type SevName, type SourceId, type StyleMap, type StyleOverrides, type StylePatch, type ThemeColors, type ThemeKind,
} from './types';
import type { StageCfg } from './stages';

export interface DiagConfig {
  theme: ThemeKind;
  powerSave: boolean;
  masters: Masters;
  /** Editor options the owner explicitly touched (others are left to the editor defaults). */
  touched: { quickSuggestions: boolean; parameterHints: boolean };
  sources: Record<SourceId, boolean>;
  defaultLevel: HighlightLevel;
  maxPerFile: number;
  styles: StyleMap;
  overrides: Record<string, Override>;
  groups: Record<string, GroupRule>;
  inline: InlineCfg;
  problems: { followEditor: boolean; showHints: boolean };
}

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const num = (v: unknown, d: number, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d);

function colorsOf(raw: unknown): ThemeColors {
  const out: ThemeColors = {};
  if (!isObj(raw)) return out;
  for (const k of COLOR_KEYS) {
    const v = raw[k];
    if (typeof v === 'string' && HEX.test(v)) out[k] = v;
  }
  return out;
}

/** Sparse stored overrides → complete, validated styles. */
export function resolveStyles(raw: unknown): StyleMap {
  const src = isObj(raw) ? raw : {};
  const out = {} as StyleMap;
  for (const id of CATEGORY_IDS) {
    const d = DEFAULT_STYLES[id];
    const r = isObj(src[id]) ? (src[id] as Record<string, unknown>) : {};
    out[id] = {
      show: bool(r.show, d.show),
      underline: oneOf(r.underline, UNDERLINE_STYLES, d.underline),
      thickness: Math.round(num(r.thickness, d.thickness, 1, 3)),
      offset: num(r.offset, d.offset, 0, 8),
      strike: bool(r.strike, d.strike),
      italic: bool(r.italic, d.italic),
      bold: bool(r.bold, d.bold),
      opacity: num(r.opacity, d.opacity, 0.2, 1),
      box: bool(r.box, d.box),
      gutter: bool(r.gutter, d.gutter),
      overview: bool(r.overview, d.overview),
      minimap: bool(r.minimap, d.minimap),
      dark: colorsOf(r.dark),
      light: colorsOf(r.light),
    };
  }
  return out;
}

const OVERRIDE_VALUES: readonly Override[] = ['default', 'error', 'warning', 'info', 'hint', 'hidden'];
const SEV_VALUES: readonly SevName[] = ['error', 'warning', 'info', 'hint'];

/** Effective code overrides / group rules = app layer merged with the workspace layer (workspace wins per key). */
function mergedBlob(s: { appValues: Values; workspaceValues: Values }, key: string): Record<string, unknown> {
  const a = s.appValues[key];
  const w = s.workspaceValues[key];
  return { ...(isObj(a) ? a : {}), ...(isObj(w) ? w : {}) };
}

function compute(): DiagConfig {
  const s = useSettings.getState();
  const v = s.values;
  const overrides: Record<string, Override> = {};
  for (const [code, o] of Object.entries(mergedBlob(s, K.overrides))) if (typeof o === 'string' && OVERRIDE_VALUES.includes(o as Override)) overrides[code.toUpperCase()] = o as Override;
  const groups: Record<string, GroupRule> = {};
  for (const [id, r] of Object.entries(mergedBlob(s, K.groups))) {
    if (!isObj(r)) continue;
    groups[id] = {
      hidden: r.hidden === true ? true : undefined,
      severity: typeof r.severity === 'string' && SEV_VALUES.includes(r.severity as SevName) ? (r.severity as SevName) : undefined,
      codes: Array.isArray(r.codes) ? r.codes.filter((c): c is string => typeof c === 'string') : undefined,
    };
  }
  const powerSave = v['system.powerSave'] === true;
  const inlineMode = oneOf<InlineMode>(v[K.inlineMode], ['off', 'currentLine', 'allLines'], 'off');
  return {
    theme: s.theme,
    powerSave,
    masters: {
      squiggles: bool(v[K.squiggles], true),
      showUnused: bool(v[K.showUnused], true),
      showDeprecated: bool(v[K.showDeprecated], true),
      lightbulb: oneOf<LightbulbMode>(v[K.lightbulb], ['off', 'onCode', 'on'], 'onCode'),
      hoverDelay: num(v[K.hoverDelay], 300, 0, 3000),
      hoverSticky: bool(v[K.hoverSticky], true),
      quickSuggestions: bool(v[K.quickSuggestions], true),
      parameterHints: bool(v[K.parameterHints], true),
    },
    touched: { quickSuggestions: K.quickSuggestions in s.appValues, parameterHints: K.parameterHints in s.appValues },
    sources: { lsp: bool(v[SOURCE_KEYS.lsp], true), xaml: bool(v[SOURCE_KEYS.xaml], true), build: bool(v[SOURCE_KEYS.build], true), git: bool(v[SOURCE_KEYS.git], true) },
    defaultLevel: oneOf<HighlightLevel>(v[K.level], ['all', 'errors', 'syntax'], 'all'),
    maxPerFile: Math.round(num(v[K.maxPerFile], 500, 10, 5000)),
    styles: resolveStyles(v[K.styles]),
    overrides,
    groups,
    // Inline messages are CPU work: forced off in Power Save Mode.
    inline: { mode: powerSave ? 'off' : inlineMode, minSeverity: oneOf<SevName>(v[K.inlineMin], SEV_VALUES, 'warning'), maxLength: Math.round(num(v[K.inlineMax], 120, 20, 400)), opacity: num(v[K.inlineOpacity], 0.7, 0.2, 1) },
    problems: { followEditor: bool(v[K.problemsFollow], false), showHints: bool(v[K.problemsHints], true) },
  };
}

let memo: { values: Values; app: Values; ws: Values; theme: ThemeKind; cfg: DiagConfig } | null = null;

/** Memoized per settings snapshot (cheap to call from hot paths). */
export function getDiagConfig(): DiagConfig {
  const s = useSettings.getState();
  if (memo && memo.values === s.values && memo.app === s.appValues && memo.ws === s.workspaceValues && memo.theme === s.theme) return memo.cfg;
  const cfg = compute();
  memo = { values: s.values, app: s.appValues, ws: s.workspaceValues, theme: s.theme, cfg };
  return cfg;
}

export function useDiagConfig(): DiagConfig {
  const values = useSettings((s) => s.values);
  const app = useSettings((s) => s.appValues);
  const ws = useSettings((s) => s.workspaceValues);
  const theme = useSettings((s) => s.theme);
  return useMemo(() => getDiagConfig(), [values, app, ws, theme]);
}

export const stageCfgOf = (cfg: DiagConfig): StageCfg => ({
  sources: cfg.sources,
  overrides: cfg.overrides,
  groups: cfg.groups,
  show: Object.fromEntries(CATEGORY_IDS.map((id) => [id, cfg.styles[id].show])) as Record<CategoryId, boolean>,
  anyGroupRule: Object.values(cfg.groups).some((g) => g.hidden || g.severity),
});

/** Signature of everything that changes pipeline output (not appearance). */
export const pipelineSig = (cfg: DiagConfig): string => JSON.stringify([cfg.sources, cfg.overrides, cfg.groups, stageCfgOf(cfg).show, cfg.defaultLevel, cfg.maxPerFile]);
export const appearanceSig = (cfg: DiagConfig): string => JSON.stringify([cfg.theme, cfg.styles, cfg.inline, cfg.masters, cfg.touched]);

// ---- writing helpers (all writes go through the settings store, so persistence/export/reset just work) ----

export type Layer = 'app' | 'workspace';
export function readLayer(key: string, layer: Layer): unknown {
  const s = useSettings.getState();
  return (layer === 'app' ? s.appValues : s.workspaceValues)[key];
}
export function writeLayer(key: string, value: unknown, layer: Layer = 'app'): void {
  const st = useSettings.getState();
  const empty = value === undefined || (isObj(value) && Object.keys(value).length === 0) || (Array.isArray(value) && value.length === 0);
  if (empty) st.resetValue(key, layer);
  else st.setValue(key, value, layer);
}

export function sparseStyles(): StyleOverrides {
  const raw = readLayer(K.styles, 'app');
  return isObj(raw) ? (raw as StyleOverrides) : {};
}

/** Persists only deviations from the defaults (so “modified” indicators and resets are accurate). */
export function patchStyle(cat: CategoryId, patch: StylePatch): void {
  const all = { ...sparseStyles() };
  const cur: Record<string, unknown> = { ...(all[cat] ?? {}) };
  const def = DEFAULT_STYLES[cat] as unknown as Record<string, unknown>;
  for (const [k, val] of Object.entries(patch)) {
    if (k === 'dark' || k === 'light') {
      const colors: Record<string, unknown> = { ...(isObj(cur[k]) ? (cur[k] as Record<string, unknown>) : {}) };
      for (const [ck, cv] of Object.entries(val as Record<string, string | undefined>)) {
        if (cv === undefined) delete colors[ck];
        else colors[ck] = cv;
      }
      if (Object.keys(colors).length) cur[k] = colors;
      else delete cur[k];
    } else if (val === def[k] || val === undefined) delete cur[k];
    else cur[k] = val;
  }
  if (Object.keys(cur).length) all[cat] = cur as StylePatch;
  else delete all[cat];
  writeLayer(K.styles, all);
}

export function resetCategory(cat: CategoryId): void {
  const all = { ...sparseStyles() };
  delete all[cat];
  writeLayer(K.styles, all);
}

export const isStyleModified = (cat: CategoryId, prop: keyof CategoryStyle | `${ThemeKind}.${keyof ThemeColors}`): boolean => {
  const sp = sparseStyles()[cat] as Record<string, unknown> | undefined;
  if (!sp) return false;
  if (prop.includes('.')) {
    const [t, c] = prop.split('.');
    const o = sp[t];
    return isObj(o) && c in o;
  }
  return prop in sp;
};

export function patchBlob(key: string, id: string, value: unknown, layer: Layer): void {
  const cur = readLayer(key, layer);
  const next: Record<string, unknown> = { ...(isObj(cur) ? cur : {}) };
  if (value === undefined) delete next[id];
  else next[id] = value;
  writeLayer(key, next, layer);
}

/** All keys owned by this feature (used by reset / export / presets). */
export const ownedKeys = (): string[] => Object.values(K).filter((k) => k !== K.userPresets);
