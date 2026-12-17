import type { SettingDefinition, SettingType } from './types';

/** Shape shared by the legacy per-agent definition lists (editor, lsp, git, tools, search). */
export interface LegacyDef {
  key: string;
  type: 'boolean' | 'number' | 'string' | 'enum';
  default: unknown;
  title: string;
  description?: string;
  enum?: readonly string[];
  min?: number;
  max?: number;
  category?: string;
  multiline?: boolean;
}

const AB = 'Appearance & Behavior';
const ED = 'Editor';
const BED = 'Build, Execution, Deployment';

const EXACT: Record<string, string[]> = {
  'editor.fontFamily': [ED, 'Font'], 'editor.persianFont': [ED, 'Font'], 'editor.fontSize': [ED, 'Font'], 'editor.lineHeight': [ED, 'Font'], 'editor.ligatures': [ED, 'Font'],
  'editor.persianMonospace': [ED, 'Persian & RTL'], 'editor.bidiMode': [ED, 'Persian & RTL'], 'editor.showZwnj': [ED, 'Persian & RTL'],
  'editor.autosave': [AB, 'System Settings'], 'editor.autosaveDelay': [AB, 'System Settings'],
  'editor.largeFileMb': [AB, 'Memory & Performance'], 'editor.hugeFileMb': [AB, 'Memory & Performance'], 'editor.maxLiveModels': [AB, 'Memory & Performance'],
  'editor.folding': [ED, 'Code Folding'],
  'ui.mainMenuSeparateToolbar': [AB, 'Appearance'],
  'lsp.server': [BED, 'Language Servers'], 'lsp.startMode': [BED, 'Language Servers'], 'lsp.roslynPath': [BED, 'Language Servers'], 'lsp.csharpLsPath': [BED, 'Language Servers'],
  'lsp.dotnetPath': [BED, 'Language Servers'], 'lsp.memoryCapMb': [BED, 'Language Servers'], 'lsp.logLevel': [BED, 'Language Servers'], 'lsp.traceTraffic': [BED, 'Language Servers'],
  'lsp.analysisScope': [ED, 'Inspections'], 'lsp.analyzerDiagnostics': [ED, 'Inspections'],
};

const RESTART = new Set(['lsp.server', 'lsp.startMode', 'lsp.roslynPath', 'lsp.csharpLsPath', 'lsp.dotnetPath', 'lsp.memoryCapMb']);
const APP_PREFIX = ['ui.', 'appearance.', 'system.', 'memory.', 'notifications.', 'advanced.', 'startup.', 'terminal.', 'experimental.'];

function pathFor(key: string, legacy: string | undefined): string[] {
  const hit = EXACT[key];
  if (hit) return hit;
  if (key.startsWith('editor.')) {
    return [ED, 'General'];
  }
  if (key.startsWith('lsp.inlay')) return [ED, 'Inlay Hints'];
  if (key.startsWith('lsp.')) return [ED, 'General'];
  if (key.startsWith('git.')) return ['Version Control', 'Git'];
  if (key.startsWith('terminal.')) return ['Tools', 'Terminal'];
  if (key.startsWith('search.')) return ['Tools', 'Search'];
  if (key.startsWith('run.')) return [BED, 'Run/Console'];
  if (key.startsWith('nuget.')) return [BED, '.NET', 'NuGet'];
  if (key.startsWith('build.') || key.startsWith('dotnet.')) return [BED, '.NET'];
  return legacy ? [legacy] : ['Advanced'];
}

const inferType = (d: LegacyDef): SettingType => (d.type === 'string' && /(^|\.)(\w*path)$/i.test(d.key) ? 'path' : d.type);

/** Converts any legacy list to registry definitions. */
export function adaptLegacy(list: readonly LegacyDef[], group?: (d: LegacyDef) => string | undefined): SettingDefinition[] {
  return list.map((d, i): SettingDefinition => ({
    key: d.key,
    type: inferType(d),
    default: d.default,
    title: d.title,
    description: d.description,
    category: pathFor(d.key, d.category),
    scope: APP_PREFIX.some((p) => d.key.startsWith(p)) ? 'app' : 'workspace',
    enum: d.enum,
    min: d.min,
    max: d.max,
    step: d.min !== undefined && d.max !== undefined && d.max - d.min <= 5 ? 0.05 : undefined,
    multiline: d.multiline ?? (d.type === 'string' && /(env|args|patterns|ignored|names)/i.test(d.key)),
    restartRequired: RESTART.has(d.key) || undefined,
    group: group?.(d) ?? d.category,
    order: i,
  }));
}
