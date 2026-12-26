import { useSettings } from '@/state/settings.store';
import type { SettingDefinition } from '@/features/settings/types';

export type ResolveMode = 'visible' | 'hover' | 'eager';
export type AccessLevel = 'private' | 'protected' | 'internal' | 'public';

export interface CodeLensSettings {
  enabled: boolean;
  references: boolean;
  implementations: boolean;
  tests: boolean;
  git: boolean;
  wpfCodeBehind: boolean;
  wpfHandlers: boolean;
  wpfBindings: boolean;
  profiler: boolean;
  showClasses: boolean;
  showInterfaces: boolean;
  showStructs: boolean;
  showRecords: boolean;
  showEnums: boolean;
  showMethods: boolean;
  showConstructors: boolean;
  showProperties: boolean;
  showFields: boolean;
  showEvents: boolean;
  minAccess: AccessLevel;
  showPrivate: boolean;
  hideZero: boolean;
  hideGenerated: boolean;
  hideTestFiles: boolean;
  maxPerFile: number;
  fontFamily: string;
  fontScale: number;
  color: string;
  hoverColor: string;
  opacity: number;
  separator: string;
  compact: boolean;
  resolveMode: ResolveMode;
  debounceMs: number;
  refreshOn: 'edit' | 'save';
  cacheTtlSec: number;
  maxFileKb: number;
  disableInPowerSave: boolean;
  logRequests: boolean;
}

const PAGE = ['Editor', 'CodeLens'];
let order = 0;
const mk = (field: keyof CodeLensSettings, type: SettingDefinition['type'], dflt: unknown, title: string, group: string, description?: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key: `codelens.${field}`, type, default: dflt, title, description, category: PAGE, scope: 'app', group, order: order++, ...extra,
});
const on = (g: (k: string) => unknown): boolean => g('codelens.enabled') === true;
const LENSES = 'Lenses';
const TARGETS = 'Show for';
const FILTERS = 'Filters';

export const CODELENS_DEFS: SettingDefinition[] = [
  mk('enabled', 'boolean', true, 'Enable CodeLens', 'General', 'Master switch (action “Toggle CodeLens”). When off no CodeLens request is sent to the server.'),
  mk('references', 'boolean', true, 'References', LENSES, '“3 references” from the language server. Expensive on large solutions — keep the analysis scope on “open files”.', { visibleWhen: on }),
  mk('implementations', 'boolean', true, 'Implementations', LENSES, '“1 implementation” above interfaces, abstract classes and abstract members (textDocument/implementation, resolved lazily).', { visibleWhen: on }),
  mk('tests', 'boolean', true, 'Tests (run / debug)', LENSES, 'Server test lenses. Shown only when a Test Explorer registers the run/debug command handler; hidden otherwise.', { visibleWhen: on }),
  mk('git', 'boolean', false, 'Git: last change / author', LENSES, 'Per type and method: “Author, 3 days ago”. Needs a Git repository.', { visibleWhen: on }),
  mk('wpfCodeBehind', 'boolean', true, 'WPF: code-behind ↔ XAML', LENSES, '“Go to XAML · 12 named elements” on *.xaml.cs classes.', { visibleWhen: on }),
  mk('wpfHandlers', 'boolean', true, 'WPF: event handler usage', LENSES, '“Used by Button.Click in MainWindow.xaml:12”.', { visibleWhen: on }),
  mk('wpfBindings', 'boolean', false, 'WPF: bindings in XAML', LENSES, '“N bindings in XAML” on ViewModel properties. Scans the project’s XAML files (cached).', { visibleWhen: on }),
  mk('profiler', 'boolean', true, 'Profiler results', LENSES, '“● 38 % of running time · 412 ms”, findings and “✔ healthy” from the recording open in the Profiler. Nothing is shown until you open one.', { visibleWhen: on }),
  mk('showClasses', 'boolean', true, 'Classes', TARGETS), mk('showInterfaces', 'boolean', true, 'Interfaces', TARGETS),
  mk('showStructs', 'boolean', true, 'Structs', TARGETS), mk('showRecords', 'boolean', true, 'Records', TARGETS),
  mk('showEnums', 'boolean', false, 'Enums', TARGETS), mk('showMethods', 'boolean', true, 'Methods', TARGETS),
  mk('showConstructors', 'boolean', false, 'Constructors', TARGETS), mk('showProperties', 'boolean', true, 'Properties', TARGETS),
  mk('showFields', 'boolean', false, 'Fields', TARGETS), mk('showEvents', 'boolean', true, 'Events', TARGETS),
  mk('minAccess', 'enum', 'private', 'Minimum accessibility', FILTERS, 'Members less accessible than this get no lens.', { enum: ['public', 'protected', 'internal', 'private'], enumLabels: { public: 'public', protected: 'protected and up', internal: 'internal and up', private: 'private and up (all)' } }),
  mk('showPrivate', 'boolean', true, 'Show for private members', FILTERS),
  mk('hideZero', 'boolean', false, 'Hide lens when the count is 0', FILTERS, 'Off = the lens stays and reads “0 references” (Monaco cannot style a single lens, so there is no dimmed look).'),
  mk('hideGenerated', 'boolean', true, 'Hide in generated files', FILTERS, '*.g.cs, *.g.i.cs, *.Designer.cs, *.AssemblyInfo.cs'),
  mk('hideTestFiles', 'boolean', false, 'Hide in test-only files', FILTERS, 'Files under a Tests folder or named *Tests.cs.'),
  mk('maxPerFile', 'number', 300, 'Maximum lenses per file', FILTERS, undefined, { min: 1, max: 5000 }),
  mk('fontFamily', 'string', '', 'Font family', 'Appearance', 'Empty = editor font.'),
  mk('fontScale', 'number', 80, 'Font size (% of editor font)', 'Appearance', undefined, { min: 50, max: 120, step: 5, unit: '%' }),
  mk('color', 'color', '', 'Text color', 'Appearance', 'Empty = theme default.'),
  mk('hoverColor', 'color', '', 'Hover color', 'Appearance', 'Empty = theme default.'),
  mk('opacity', 'number', 100, 'Opacity', 'Appearance', undefined, { min: 20, max: 100, step: 5, unit: '%' }),
  mk('separator', 'string', '|', 'Separator', 'Appearance', 'Between lenses on one line (best effort: replaces Monaco’s “|”).'),
  mk('compact', 'boolean', false, 'Compact mode', 'Appearance', 'Smaller text. Monaco reserves a full editor line for lenses; the gap itself cannot be reduced (documented limitation).'),
  mk('resolveMode', 'enum', 'visible', 'Resolve mode', 'Behavior', 'visible: resolve lenses as they scroll into view. hover: show “…” until you click. eager: resolve every lens of the current file at once.', { enum: ['visible', 'hover', 'eager'], enumLabels: { visible: 'Visible lenses only', hover: 'On demand (click)', eager: 'Eager for the current file' } }),
  mk('debounceMs', 'number', 500, 'Refresh delay after edits (ms)', 'Behavior', undefined, { min: 0, max: 10000, step: 50, unit: 'ms' }),
  mk('refreshOn', 'enum', 'edit', 'Refresh', 'Behavior', undefined, { enum: ['edit', 'save'], enumLabels: { edit: 'While editing (debounced)', save: 'On save' } }),
  mk('cacheTtlSec', 'number', 60, 'Cache lifetime (seconds)', 'Behavior', 'Resolved lenses are reused for this long when the document is unchanged.', { min: 0, max: 3600 }),
  mk('maxFileKb', 'number', 512, 'Disable in files larger than (KB, 0 = never)', 'Behavior', undefined, { min: 0, max: 100000 }),
  mk('disableInPowerSave', 'boolean', true, 'Disable in Power Save Mode', 'Behavior'),
  mk('logRequests', 'boolean', false, 'Log lens requests', 'Advanced', 'Writes every provide/resolve to the Language Server log.'),
];

const DEF = new Map(CODELENS_DEFS.map((d) => [d.key, d]));
function coerce(d: SettingDefinition, v: unknown): unknown {
  switch (d.type) {
    case 'boolean': return typeof v === 'boolean' ? v : d.default;
    case 'number': return typeof v === 'number' && Number.isFinite(v) ? Math.min(d.max ?? v, Math.max(d.min ?? v, v)) : d.default;
    case 'enum': return typeof v === 'string' && d.enum?.includes(v) ? v : d.default;
    default: return typeof v === 'string' ? v : d.default;
  }
}
export function resolveCodeLens(values: Record<string, unknown>): CodeLensSettings {
  const out: Record<string, unknown> = {};
  for (const [key, d] of DEF) out[key.slice('codelens.'.length)] = coerce(d, values[key]);
  return out as unknown as CodeLensSettings;
}
export const getCodeLensSettings = (): CodeLensSettings => resolveCodeLens(useSettings.getState().values);

export function codeLensGate(s: CodeLensSettings, sizeChars: number, values: Record<string, unknown> = useSettings.getState().values): { on: boolean; reason?: string } {
  if (!s.enabled) return { on: false, reason: 'disabled in settings' };
  if (values['system.powerSave'] === true && s.disableInPowerSave) return { on: false, reason: 'Power Save Mode' };
  if (s.maxFileKb > 0 && sizeChars > s.maxFileKb * 1024) return { on: false, reason: `file larger than ${s.maxFileKb} KB` };
  return { on: true };
}

export function onCodeLensChanged(cb: (next: CodeLensSettings, prev: CodeLensSettings) => void): () => void {
  const sig = (v: Record<string, unknown>): string => JSON.stringify([resolveCodeLens(v), v['system.powerSave'], v['editor.fontSize']]);
  let prev = sig(useSettings.getState().values);
  let prevS = getCodeLensSettings();
  return useSettings.subscribe((s) => {
    const now = sig(s.values);
    if (now === prev) return;
    prev = now;
    const next = resolveCodeLens(s.values);
    const old = prevS;
    prevS = next;
    cb(next, old);
  });
}
