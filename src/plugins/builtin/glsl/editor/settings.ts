// Settings of the plugin (Settings ▸ Editor ▸ Languages ▸ GLSL). Keys are `glsl.*`.
import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import { DIAGNOSTIC_GROUPS, parseOverrides } from './severity';
import type { ServerSettings } from './protocol';
import type { TargetChoice } from './protocol';
import { presetById, TARGET_PRESETS } from './targets';
import { INLAY_KINDS } from './settingsKeys';

export const CATEGORY = ['Editor', 'Languages', 'GLSL'];
export { INLAY_KINDS };

const define = (key: string, type: SettingDefinition['type'], def: unknown, title: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key: `glsl.${key}`,
  type,
  default: def,
  title,
  group,
  category: CATEGORY,
  scope: 'workspace',
  ...extra,
});

export function settingDefinitions(): SettingDefinition[] {
  return [
    define('defaultTarget', 'enum', 'auto', 'Default target', 'Target', {
      enum: ['auto', ...TARGET_PRESETS.map((p) => p.id)],
      enumLabels: { auto: 'From #version (OpenGL 4.60)', ...Object.fromEntries(TARGET_PRESETS.map((p) => [p.id, p.label])) },
      description: '#version and #pragma in a file, then .kekenik/shader-targets.json, win over this.',
    }),
    define('diagnostics.enable', 'boolean', true, 'Show diagnostics', 'Diagnostics'),
    define('diagnostics.delayMs', 'number', 200, 'Delay after typing', 'Diagnostics', { min: 50, max: 2000, step: 50, unit: 'ms' }),
    ...DIAGNOSTIC_GROUPS.map((g) =>
      define(`diagnostics.severity.${g.id}`, 'enum', 'default', `Severity: ${g.title}`, 'Diagnostics', { enum: ['default', 'error', 'warning', 'information', 'hint', 'off'] }),
    ),
    define('diagnostics.overrides', 'string[]', [], 'Per-code severity overrides', 'Diagnostics', { description: 'Entries such as GLSL6007=off or GLSL3001=warning.' }),
    define('semanticHighlighting', 'boolean', true, 'Semantic highlighting', 'Editor'),
    define('codeLens.references', 'boolean', false, 'Reference counts above functions', 'Editor'),
    ...INLAY_KINDS.map((kind) => define(`inlayHints.${kind}`, 'boolean', kind === 'parameter' || kind === 'localSize', `Inlay hints: ${kind}`, 'Inlay hints')),
    define('completion.snippets', 'boolean', true, 'Offer snippets', 'Completion'),
    define('completion.autoParen', 'boolean', true, 'Insert parentheses for functions', 'Completion'),
    define('completion.showDeprecated', 'boolean', true, 'Show deprecated built-ins', 'Completion'),
    define('format.braceStyle', 'enum', 'allman', 'Brace style', 'Formatting', { enum: ['allman', 'kr'], enumLabels: { allman: 'Next line (Allman)', kr: 'Same line (K&R)' } }),
    define('format.maxBlankLines', 'number', 1, 'Maximum consecutive blank lines', 'Formatting', { min: 0, max: 5, step: 1 }),
    define('format.alignAssignments', 'boolean', false, 'Align consecutive assignments', 'Formatting'),
    define('format.indentDirectives', 'boolean', false, 'Indent preprocessor directives', 'Formatting'),
    define('includePaths', 'string[]', [], 'Include search paths', 'Includes', { description: 'Searched after the folder of the file and the workspace root. ${workspaceFolder} is supported.' }),
    define('maxFileSizeKB', 'number', 1500, 'Analysis size limit', 'Performance', { min: 100, max: 20000, step: 100, unit: 'KB', description: 'Larger files keep syntax highlighting, folding and formatting only.' }),
  ];
}

export const flag = (key: string): boolean => getSetting<boolean>(`glsl.${key}`) !== false;

export function serverSettings(powerSave: boolean): ServerSettings {
  return {
    diagnostics: flag('diagnostics.enable'),
    delayMs: getSetting<number>('glsl.diagnostics.delayMs') ?? 200,
    severity: parseOverrides(
      Object.fromEntries(DIAGNOSTIC_GROUPS.map((g) => [g.id, getSetting<string>(`glsl.diagnostics.severity.${g.id}`)])),
      getSetting<string[]>('glsl.diagnostics.overrides') ?? [],
    ),
    includePaths: getSetting<string[]>('glsl.includePaths') ?? [],
    maxFileSizeKB: getSetting<number>('glsl.maxFileSizeKB') ?? 1500,
    snippets: flag('completion.snippets'),
    autoParen: flag('completion.autoParen'),
    showDeprecated: flag('completion.showDeprecated'),
    powerSave,
  };
}

export const defaultTargetChoice = (): TargetChoice => presetById(getSetting<string>('glsl.defaultTarget'))?.choice ?? {};
