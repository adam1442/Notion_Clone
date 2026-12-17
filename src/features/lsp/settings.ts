import { useSettings } from '@/state/settings.store';
import type { SettingDef } from '@/features/editor/editorSettings';

export type AnalysisScope = 'openFiles' | 'fullSolution' | 'none';
export type ServerChoice = 'auto' | 'roslyn' | 'csharp-ls' | 'demo';

/** Typed view of the `lsp.*` settings. */
export interface LspSettings {
  server: ServerChoice;
  autoInstall: boolean;
  roslynPath: string;
  csharpLsPath: string;
  dotnetPath: string;
  analysisScope: AnalysisScope;
  analyzerDiagnostics: boolean;
  memoryCapMb: number;
  extraEnv: string;
  startMode: 'lazy' | 'on-workspace-open';
  semanticHighlighting: boolean;
  inlayParameterNames: boolean;
  inlayParameterLiteralsOnly: boolean;
  inlayVariableTypes: boolean;
  inlayLambdaParameterTypes: boolean;
  inlayImplicitObjectCreation: boolean;
  completionUnimportedTypes: boolean;
  completionSnippets: boolean;
  codeLens: boolean;
  formatOnType: boolean;
  organizeImportsOnFormat: boolean;
  logLevel: 'Trace' | 'Debug' | 'Information' | 'Warning' | 'Error';
  traceTraffic: boolean;
}

export type LspSettingDef = Omit<SettingDef, 'key'> & { key: `lsp.${string}`; field: keyof LspSettings };

const def = <K extends keyof LspSettings>(
  field: K,
  type: SettingDef['type'],
  dflt: LspSettings[K],
  title: string,
  description: string,
  category: string,
  extra: Partial<Pick<SettingDef, 'enum' | 'min' | 'max'>> = {},
): LspSettingDef => ({ key: `lsp.${field}`, field, type, default: dflt as boolean | number | string, title, description, category, ...extra });

/** Declarative definitions rendered by the Settings UI (agent 8). Only overrides are persisted in the settings store. */
export const LSP_SETTING_DEFS: readonly LspSettingDef[] = [
  def('server', 'enum', 'auto', 'Language server', 'auto = Roslyn LS when a .NET SDK is found, else csharp-ls; the browser preview always uses the demo server.', 'Language Server', { enum: ['auto', 'roslyn', 'csharp-ls', 'demo'] }),
  def('startMode', 'enum', 'lazy', 'Start mode', 'lazy = start the server when the first C# file opens (saves RAM).', 'Language Server', { enum: ['lazy', 'on-workspace-open'] }),
  def('autoInstall', 'boolean', true, 'Download language server automatically', 'Desktop: download the Roslyn language server (about 65 MB) into the portable data/tools folder the first time it is needed. When off, set the path below or install it manually.', 'Language Server'),
  def('roslynPath', 'string', '', 'Roslyn LS path', 'Path to Microsoft.CodeAnalysis.LanguageServer.dll (empty = auto-detect).', 'Language Server'),
  def('csharpLsPath', 'string', '', 'csharp-ls executable', 'Path to the csharp-ls tool (empty = "csharp-ls" from PATH).', 'Language Server'),
  def('dotnetPath', 'string', '', 'dotnet executable', 'Path to dotnet (empty = from PATH).', 'Language Server'),
  def('memoryCapMb', 'number', 1536, 'Memory cap (MB)', 'Becomes DOTNET_GCHeapHardLimit for the server process; 0 = unlimited and also skips the other GC memory tuning variables.', 'Language Server', { min: 0, max: 32768 }),
  def('extraEnv', 'string', '', 'Extra server environment', 'One NAME=value per line, applied to the language-server process after the memory settings (NAME= removes a variable). Defaults set by the app: DOTNET_GCConserveMemory=7, DOTNET_GCgen0MaxBudget=600000 (hex), DOTNET_TieredPGO=0, DOTNET_TC_QuickJitForLoops=1, DOTNET_gcServer=0, DOTNET_NOLOGO=1, MSBUILDDISABLENODEREUSE=1.', 'Language Server'),
  def('logLevel', 'enum', 'Information', 'Server log level', 'Passed to Roslyn LS as --logLevel.', 'Language Server', { enum: ['Trace', 'Debug', 'Information', 'Warning', 'Error'] }),
  def('analysisScope', 'enum', 'openFiles', 'Analysis scope', 'Which files get compiler/analyzer diagnostics. openFiles is far cheaper on weak machines.', 'Analysis', { enum: ['openFiles', 'fullSolution', 'none'] }),
  def('analyzerDiagnostics', 'boolean', true, 'Analyzer diagnostics', 'Run Roslyn analyzers (style/quality rules) in addition to compiler errors.', 'Analysis'),
  def('semanticHighlighting', 'boolean', true, 'Semantic highlighting', 'Use semantic tokens from the language server.', 'Editor'),
  def('inlayParameterNames', 'boolean', true, 'Inlay hints: parameter names', 'Show parameter names at call sites.', 'Inlay Hints'),
  def('inlayParameterLiteralsOnly', 'boolean', true, 'Parameter hints only for literals', 'Suppress hints for non-literal arguments.', 'Inlay Hints'),
  def('inlayVariableTypes', 'boolean', false, 'Inlay hints: variable types', 'Show inferred types for var.', 'Inlay Hints'),
  def('inlayLambdaParameterTypes', 'boolean', false, 'Inlay hints: lambda parameter types', 'Show inferred lambda parameter types.', 'Inlay Hints'),
  def('inlayImplicitObjectCreation', 'boolean', false, 'Inlay hints: implicit new()', 'Show the type of target-typed new().', 'Inlay Hints'),
  def('completionUnimportedTypes', 'boolean', true, 'Complete unimported types', 'Offer types from namespaces that are not imported yet (adds a using).', 'Completion'),
  def('completionSnippets', 'boolean', true, 'Snippet completion items', 'Allow snippet-formatted completion items.', 'Completion'),
  def('codeLens', 'boolean', false, 'Code lens (references)', 'Show reference counts above members (off by default; costs CPU/RAM).', 'Editor'),
  def('formatOnType', 'boolean', true, 'Format on type', 'Format after typing ; } and newline.', 'Editor'),
  def('organizeImportsOnFormat', 'boolean', false, 'Organize usings on format', 'Sort/remove usings when formatting the document.', 'Editor'),
  def('traceTraffic', 'boolean', false, 'Trace JSON-RPC traffic', 'Record every message in the Output log (slow; for debugging).', 'Diagnostics'),
];

function coerce(d: LspSettingDef, v: unknown): unknown {
  switch (d.type) {
    case 'boolean':
      return typeof v === 'boolean' ? v : d.default;
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v)) : d.default;
    case 'enum':
      return typeof v === 'string' && d.enum?.includes(v) ? v : d.default;
    default:
      return typeof v === 'string' ? v : d.default;
  }
}

export function resolveLspSettings(values: Record<string, unknown>): LspSettings {
  const out: Record<string, unknown> = {};
  for (const d of LSP_SETTING_DEFS) out[d.field] = coerce(d, values[d.key]);
  return out as unknown as LspSettings;
}

export function getLspSettings(): LspSettings {
  return resolveLspSettings(useSettings.getState().values);
}

/** Calls `cb` whenever any `lsp.*` value changes. */
export function onLspSettingsChanged(cb: (next: LspSettings, prev: LspSettings) => void): () => void {
  let prev = getLspSettings();
  let prevJson = JSON.stringify(prev);
  return useSettings.subscribe((s) => {
    const next = resolveLspSettings(s.values);
    const json = JSON.stringify(next);
    if (json === prevJson) return;
    const old = prev;
    prev = next;
    prevJson = json;
    cb(next, old);
  });
}
