import { useSettings } from '@/state/settings.store';
import { useInlayServer } from './state';
import type { SettingDefinition } from '@/features/settings/types';

/** Declarative inlay-hint settings (Editor ▸ Inlay Hints). Values live under `inlay.*`. */
export type InlayDisplayMode = 'on' | 'off' | 'offUnlessPressed' | 'onUnlessPressed';
export type InlayColorSlot = 'typeFg' | 'typeBg' | 'paramFg' | 'paramBg';

export interface InlaySettings {
  enabled: boolean;
  displayMode: InlayDisplayMode;
  paramNames: boolean;
  paramLiterals: boolean;
  paramObjectCreation: boolean;
  paramIndexers: boolean;
  paramOther: boolean;
  suppressSameName: boolean;
  suppressSuffix: boolean;
  suppressIntent: boolean;
  typeVar: boolean;
  typeLambda: boolean;
  typeImplicitNew: boolean;
  typeCollection: boolean;
  /** Percent of the editor font size; 0 = Monaco default (90 %). */
  fontScale: number;
  fontFamily: string;
  opacity: number;
  padding: boolean;
  maxLength: number;
  debounceMs: number;
  visibleOnly: boolean;
  maxFileKb: number;
  disableInPowerSave: boolean;
  basicFallback: boolean;
}

const PAGE = ['Editor', 'Inlay Hints'];
let order = 0;
const mk = (key: string, type: SettingDefinition['type'], dflt: unknown, title: string, group: string, description?: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key: `inlay.${key}`, type, default: dflt, title, description, category: PAGE, scope: 'app', group, order: order++, ...extra,
});
const SERVER = 'Server hints (Roslyn LS)';
const COLORS = ['dark', 'light'] as const;
const SLOTS: [InlayColorSlot, string][] = [['typeFg', 'Type hint text'], ['typeBg', 'Type hint background'], ['paramFg', 'Parameter hint text'], ['paramBg', 'Parameter hint background']];

export const COLOR_DEFAULTS: Record<(typeof COLORS)[number], Record<InlayColorSlot, string>> = {
  dark: { typeFg: '#8fa3b8', typeBg: 'rgba(80,100,125,0.28)', paramFg: '#a39bb8', paramBg: 'rgba(110,95,140,0.26)' },
  light: { typeFg: '#5d7186', typeBg: 'rgba(150,175,205,0.30)', paramFg: '#6f6590', paramBg: 'rgba(170,150,205,0.28)' },
};

export const colorKey = (theme: 'dark' | 'light', slot: InlayColorSlot): string => `inlay.color.${theme}.${slot}`;

export const INLAY_DEFS: SettingDefinition[] = [
  mk('enabled', 'boolean', true, 'Show inlay hints', 'General', 'Master switch. Turning it off also tells Roslyn LS to stop computing hints.'),
  mk('displayMode', 'enum', 'on', 'Display mode', 'General', 'Maps to Monaco’s editor.inlayHints.enabled. “Only while holding Ctrl+Alt” hides the hints until you hold the keys.', {
    enum: ['on', 'off', 'offUnlessPressed', 'onUnlessPressed'],
    enumLabels: { on: 'Always on', off: 'Off', offUnlessPressed: 'Only while holding Ctrl+Alt', onUnlessPressed: 'On, hidden while holding Ctrl+Alt' },
  }),
  mk('paramNames', 'boolean', true, 'Parameter name hints', SERVER, 'Show parameter names at call sites (master switch for the options below).'),
  mk('paramLiterals', 'boolean', true, 'For literals', SERVER, 'Foo(count: 42, name: "x")', { visibleWhen: (g) => g('inlay.paramNames') === true }),
  mk('paramObjectCreation', 'boolean', false, 'For object creation', SERVER, 'new Point(x: a, y: b)', { visibleWhen: (g) => g('inlay.paramNames') === true }),
  mk('paramIndexers', 'boolean', false, 'For indexers', SERVER, undefined, { visibleWhen: (g) => g('inlay.paramNames') === true }),
  mk('paramOther', 'boolean', false, 'For other parameters', SERVER, 'Non-literal arguments of ordinary calls.', { visibleWhen: (g) => g('inlay.paramNames') === true }),
  mk('suppressSameName', 'boolean', true, 'Suppress when the argument name equals the parameter name', SERVER),
  mk('suppressSuffix', 'boolean', true, 'Suppress when names differ only by suffix', SERVER),
  mk('suppressIntent', 'boolean', true, 'Suppress when the parameter name matches the method’s intent', SERVER, 'e.g. SetName(value), Add(item).'),
  mk('typeVar', 'boolean', false, 'Type hints for implicit “var”', SERVER),
  mk('typeLambda', 'boolean', false, 'Type hints for lambda parameters', SERVER),
  mk('typeImplicitNew', 'boolean', false, 'Type hints for target-typed new()', SERVER),
  mk('typeCollection', 'boolean', false, 'Type hints for collection expressions', SERVER, 'Newer Roslyn builds only; ignored by older servers. foreach/deconstruction hints are not offered by Roslyn LS.'),
  mk('fontScale', 'number', 85, 'Font size (% of editor font)', 'Appearance', '0 = Monaco default.', { min: 0, max: 120, step: 5, unit: '%' }),
  mk('fontFamily', 'string', '', 'Font family', 'Appearance', 'Empty = editor font.'),
  mk('opacity', 'number', 100, 'Opacity', 'Appearance', undefined, { min: 20, max: 100, step: 5, unit: '%' }),
  mk('padding', 'boolean', true, 'Padding around hints', 'Appearance'),
  mk('maxLength', 'number', 43, 'Maximum length (characters, 0 = unlimited)', 'Appearance', 'Longer hints are cut with an ellipsis.', { min: 0, max: 400 }),
  ...COLORS.flatMap((t) => SLOTS.map(([slot, label], i) => mk(`color.${t}.${slot}`, 'color', '', `${label} (${t} themes)`, t === 'dark' ? 'Colors — dark themes' : 'Colors — light themes', i === 0 ? 'Empty = built-in default.' : undefined))),
  mk('debounceMs', 'number', 300, 'Refresh delay after edits (ms)', 'Behavior', 'Applied to settings changes and server refresh requests.', { min: 0, max: 5000, step: 50, unit: 'ms' }),
  mk('visibleOnly', 'boolean', true, 'Only request the visible region', 'Behavior', 'Off = ask for the whole file (slower on big files).'),
  mk('maxFileKb', 'number', 512, 'Disable in files larger than (KB, 0 = never)', 'Behavior', undefined, { min: 0, max: 100000 }),
  mk('disableInPowerSave', 'boolean', true, 'Disable in Power Save Mode', 'Behavior', 'Turn off to keep hints while Power Save Mode is on.'),
  mk('basicFallback', 'boolean', true, 'Use built-in basic hints when the server has none', 'Behavior', 'Parameter-name hints for calls to methods declared in open files (csharp-ls has no inlay hints).'),
];

/** Server-dependent rows are hidden while the active server has no inlayHintProvider (basic hints ignore them). */
const serverOk = (): boolean => useInlayServer.getState().supported !== false;
for (let i = 0; i < INLAY_DEFS.length; i++) {
  const d = INLAY_DEFS[i];
  if (d.group !== SERVER) continue;
  const inner = d.visibleWhen;
  INLAY_DEFS[i] = { ...d, visibleWhen: (g) => serverOk() && (inner?.(g) ?? true) };
}

const FIELD: Record<keyof InlaySettings, string> = Object.fromEntries(
  (['enabled', 'displayMode', 'paramNames', 'paramLiterals', 'paramObjectCreation', 'paramIndexers', 'paramOther', 'suppressSameName', 'suppressSuffix', 'suppressIntent', 'typeVar', 'typeLambda', 'typeImplicitNew', 'typeCollection', 'fontScale', 'fontFamily', 'opacity', 'padding', 'maxLength', 'debounceMs', 'visibleOnly', 'maxFileKb', 'disableInPowerSave', 'basicFallback'] as const).map((k) => [k, `inlay.${k}`]),
) as Record<keyof InlaySettings, string>;

const DEF = new Map(INLAY_DEFS.map((d) => [d.key, d]));

function coerce(d: SettingDefinition, v: unknown): unknown {
  switch (d.type) {
    case 'boolean': return typeof v === 'boolean' ? v : d.default;
    case 'number': return typeof v === 'number' && Number.isFinite(v) ? Math.min(d.max ?? v, Math.max(d.min ?? v, v)) : d.default;
    case 'enum': return typeof v === 'string' && d.enum?.includes(v) ? v : d.default;
    default: return typeof v === 'string' ? v : d.default;
  }
}
export function resolveInlay(values: Record<string, unknown>): InlaySettings {
  const out: Record<string, unknown> = {};
  for (const [field, key] of Object.entries(FIELD)) out[field] = coerce(DEF.get(key) as SettingDefinition, values[key]);
  return out as unknown as InlaySettings;
}
export const getInlaySettings = (): InlaySettings => resolveInlay(useSettings.getState().values);

export function inlayColor(values: Record<string, unknown>, theme: 'dark' | 'light', slot: InlayColorSlot): string {
  const v = values[colorKey(theme, slot)];
  return typeof v === 'string' && v.trim() ? v.trim() : COLOR_DEFAULTS[theme][slot];
}

/** Why hints are (not) wanted for a document of `sizeChars` characters. */
export function inlayGate(s: InlaySettings, sizeChars: number, values: Record<string, unknown> = useSettings.getState().values): { on: boolean; reason?: string } {
  if (!s.enabled || s.displayMode === 'off') return { on: false, reason: 'disabled in settings' };
  if (values['system.powerSave'] === true && s.disableInPowerSave) return { on: false, reason: 'Power Save Mode' };
  if (s.maxFileKb > 0 && sizeChars > s.maxFileKb * 1024) return { on: false, reason: `file larger than ${s.maxFileKb} KB` };
  return { on: true };
}

/** Fires (once per distinct change) when anything that affects inlay hints changes. */
export function onInlayChanged(cb: (next: InlaySettings) => void): () => void {
  const sig = (v: Record<string, unknown>): string => JSON.stringify([resolveInlay(v), INLAY_DEFS.filter((d) => d.key.startsWith('inlay.color')).map((d) => v[d.key]), v['system.powerSave'], v['editor.fontSize']]);
  let prev = sig(useSettings.getState().values);
  return useSettings.subscribe((s) => {
    const now = sig(s.values);
    if (now === prev) return;
    prev = now;
    cb(resolveInlay(s.values));
  });
}
