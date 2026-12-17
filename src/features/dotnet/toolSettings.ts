import { useSettings } from '@/state/settings.store';
import { getDefinition as getCentralDefinition } from '@/features/settings/registry';

/**
 * Declarative settings of agent 5 (terminal, build, run, nuget, dotnet). Agent 8 renders the Settings UI from
 * `ALL_TOOL_SETTING_DEFS`; values live in the shared settings store under their full key (only overrides are persisted).
 */
export type ToolSettingType = 'boolean' | 'number' | 'string' | 'enum';

export interface ToolSettingDef {
  key: string;
  type: ToolSettingType;
  default: boolean | number | string;
  title: string;
  description: string;
  enum?: readonly string[];
  min?: number;
  max?: number;
  category: string;
  /** Multi-line text editor hint for the settings UI. */
  multiline?: boolean;
}

const cores = (): number => (typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2);

const B = (key: string, def: boolean, title: string, description: string, category: string): ToolSettingDef => ({ key, type: 'boolean', default: def, title, description, category });
const N = (key: string, def: number, min: number, max: number, title: string, description: string, category: string): ToolSettingDef => ({ key, type: 'number', default: def, min, max, title, description, category });
const S = (key: string, def: string, title: string, description: string, category: string, multiline = false): ToolSettingDef => ({ key, type: 'string', default: def, title, description, category, multiline });
const E = (key: string, def: string, values: readonly string[], title: string, description: string, category: string): ToolSettingDef => ({ key, type: 'enum', default: def, enum: values, title, description, category });

export const DEFAULT_TERMINAL_ENV = 'DOTNET_CLI_UI_LANGUAGE=en\nDOTNET_NOLOGO=1\nDOTNET_CLI_TELEMETRY_OPTOUT=1';

export const TERMINAL_SETTING_DEFS: readonly ToolSettingDef[] = [
  N('terminal.scrollback', 5000, 200, 100000, 'Scrollback lines', 'Lines kept per terminal tab. Memory use grows linearly with this value; 5 000 is a good balance for weak machines.', 'Terminal'),
  B('terminal.gpuAcceleration', false, 'GPU acceleration (WebGL renderer)', 'Off by default: the DOM renderer is slower for huge output but uses far less GPU memory and works on old integrated GPUs/drivers.', 'Terminal'),
  S('terminal.fontFamily', '', 'Font family', "CSS font stack for the terminal, e.g. \"Cascadia Mono\", Consolas, Vazirmatn. Empty = the editor monospace font. Installed system fonts can be used; the bundled mono font and monospace are always kept as fallbacks.", 'Terminal'),
  N('terminal.fontSize', 13, 8, 32, 'Font size', 'Terminal font size in px.', 'Terminal'),
  N('terminal.lineHeight', 1, 1, 2, 'Line height', 'Multiplier of the font size (1 = tight, 1.2 = airy).', 'Terminal'),
  E('terminal.fontWeight', 'normal', ['normal', '500', 'bold'], 'Font weight', 'Weight of regular terminal text.', 'Terminal'),
  E('terminal.cursorStyle', 'block', ['block', 'bar', 'underline'], 'Cursor style', 'Shape of the terminal cursor.', 'Terminal'),
  B('terminal.cursorBlink', true, 'Cursor blink', 'Blinking cursor (a repaint timer; turn off to save CPU on weak machines).', 'Terminal'),
  S('terminal.defaultProfile', '', 'Default shell profile', 'Profile id (e.g. pwsh, powershell, cmd, git-bash). Empty = first detected shell.', 'Terminal'),
  B('terminal.forceUtf8', true, 'Force UTF-8 in PowerShell and cmd', 'Desktop: PowerShell starts with [Console]::OutputEncoding/$OutputEncoding = UTF-8 and cmd runs “chcp 65001” so Persian/Unicode output renders correctly. Trade-off: legacy console programs that rely on the OEM code page may print differently, and PowerShell runs one extra start-up command (a few ms). Only applies to new terminals; shells started with their own -Command / /K arguments are left alone.', 'Terminal'),
  B('terminal.copyOnSelect', false, 'Copy on select', 'Copy the selection to the clipboard as soon as it is made.', 'Terminal'),
  S('terminal.env', DEFAULT_TERMINAL_ENV, 'Environment variables', 'One NAME=value per line, passed to every new terminal (CLI language, no logo banner, telemetry opt-out).', 'Terminal', true),
  N('terminal.detachThreshold', 4, 1, 50, 'Detach threshold (tabs)', 'When the tool window is hidden and more than this many tabs exist, xterm DOM/renderers are disposed and the output is kept in a bounded buffer; shells keep running.', 'Terminal'),
];

export const BUILD_SETTING_DEFS: readonly ToolSettingDef[] = [
  E('build.verbosity', 'minimal', ['quiet', 'minimal', 'normal', 'detailed', 'diagnostic'], 'MSBuild verbosity', 'Passed as -v:<level>. “minimal” keeps output parseable and small.', 'Build'),
  B('build.lowMemoryMode', true, 'Low-memory build mode', 'Adds --disable-build-servers, -nodeReuse:false and -p:UseSharedCompilation=false so MSBuild/Roslyn/Razor servers do not stay resident (they otherwise hold hundreds of MB). Slightly slower repeat builds. On by default for this product.', 'Build'),
  N('build.maxCpuCount', Math.max(1, cores() - 1), 1, 64, 'Max CPU count', 'Passed as -m:<n> (only in low-memory mode).', 'Build'),
  S('build.extraArgs', '', 'Extra MSBuild arguments', 'Appended to every build/restore/clean/test/publish invocation.', 'Build'),
  N('build.bufferLines', 20000, 1000, 500000, 'Output buffer (lines)', 'Ring buffer size for the raw build output; older lines are dropped with a notice.', 'Build'),
];

export const RUN_SETTING_DEFS: readonly ToolSettingDef[] = [
  B('run.buildBeforeRun', true, 'Build before run', 'Run a build (shown in the Build window) before launching; a failed build does not launch.', 'Run'),
  B('run.openBrowser', false, 'Open browser automatically', 'Open the first detected http(s) URL in the browser when a web app starts.', 'Run'),
  N('run.consoleBufferLines', 20000, 1000, 500000, 'Console buffer (lines)', 'Ring buffer per Run tab; older lines are dropped with a notice.', 'Run'),
];

export const NUGET_SETTING_DEFS: readonly ToolSettingDef[] = [
  S('nuget.sources', 'https://api.nuget.org/v3/index.json', 'Package sources', 'One v3 index URL per line, in addition to nuget.config sources.', 'NuGet', true),
  B('nuget.includePrerelease', false, 'Include prerelease', 'Default state of the “Prerelease” toggle in Browse.', 'NuGet'),
  N('nuget.cacheTtlSeconds', 300, 0, 86400, 'Response cache TTL (s)', 'In-memory cache lifetime for search/version responses.', 'NuGet'),
  E('nuget.offlineDemo', 'auto', ['auto', 'always', 'never'], 'Offline demo data', 'auto = fall back to built-in sample data when the network/CORS blocks nuget.org (browser preview).', 'NuGet'),
];

export const DOTNET_SETTING_DEFS: readonly ToolSettingDef[] = [
  S('dotnet.path', '', 'dotnet executable', 'Override the dotnet executable. Empty = resolve from PATH.', '.NET'),
  E('dotnet.sdkPreference', 'global-json', ['global-json', 'highest', 'highest-stable'], 'SDK preference', 'global-json honours global.json (rollForward); otherwise highest installed SDK.', '.NET'),
  S('dotnet.env', '', 'Extra environment variables', 'One NAME=value per line, added to every dotnet process (DOTNET_*).', '.NET', true),
];

export const ALL_TOOL_SETTING_DEFS: readonly ToolSettingDef[] = [...TERMINAL_SETTING_DEFS, ...BUILD_SETTING_DEFS, ...RUN_SETTING_DEFS, ...NUGET_SETTING_DEFS, ...DOTNET_SETTING_DEFS];

const DEFAULTS = new Map(ALL_TOOL_SETTING_DEFS.map((d) => [d.key, d]));

function coerce(def: ToolSettingDef, raw: unknown): boolean | number | string {
  switch (def.type) {
    case 'boolean':
      return typeof raw === 'boolean' ? raw : (def.default as boolean);
    case 'number': {
      const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : (def.default as number);
      return Math.min(def.max ?? n, Math.max(def.min ?? n, n));
    }
    case 'enum':
      return typeof raw === 'string' && def.enum?.includes(raw) ? raw : (def.default as string);
    default:
      return typeof raw === 'string' ? raw : (def.default as string);
  }
}

/**
 * Keys that belong to the central settings registry (memory.*, editor.*, …) are still readable through this module:
 * the value is validated against the registered definition. Truly unknown keys throw (a programming error).
 */
function centralValue(key: string): boolean | number | string {
  const def = getCentralDefinition(key);
  if (!def) throw new Error(`Unknown setting ${key}`);
  const raw = useSettings.getState().values[key];
  if (raw === undefined) return def.default as boolean | number | string;
  if (def.type === 'boolean') return typeof raw === 'boolean' ? raw : (def.default as boolean);
  if (def.type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return def.default as number;
    return Math.min(def.max ?? raw, Math.max(def.min ?? raw, raw));
  }
  if (def.type === 'enum') return typeof raw === 'string' && (!def.enum || def.enum.includes(raw)) ? raw : (def.default as string);
  return typeof raw === 'string' ? raw : (def.default as string);
}

/** Typed read of a setting (override → default). Safe to call from non-React code. */
export function getSetting<T extends boolean | number | string>(key: string): T {
  const def = DEFAULTS.get(key);
  if (!def) return centralValue(key) as T;
  return coerce(def, useSettings.getState().values[key]) as T;
}

/** Reactive variant for components. */
export function useSetting<T extends boolean | number | string>(key: string): T {
  const def = DEFAULTS.get(key);
  const raw = useSettings((s) => s.values[key]);
  if (!def) return centralValue(key) as T;
  return coerce(def, raw) as T;
}

/** Parses `NAME=value` lines (comments with # allowed). */
export function parseEnvLines(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i <= 0) continue;
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return env;
}
