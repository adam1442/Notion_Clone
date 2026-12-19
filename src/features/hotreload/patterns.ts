/**
 * Everything that depends on the exact text/flags of `dotnet watch` lives here, so it can be replaced after checking a real run
 * (`dotnet watch --help`, and the output of a real session). Status: documented strings from Microsoft Learn and the dotnet/sdk
 * sources; NOT yet verified on a Windows device (see docs/HOT_RELOAD.md).
 */

export const WATCH_FLAGS = {
  command: ['watch', 'run'] as readonly string[],
  project: '--project',
  nonInteractive: '--non-interactive',
  noHotReload: '--no-hot-reload',
  noLaunchProfile: '--no-launch-profile',
  launchProfile: '--launch-profile',
  verbose: '--verbose',
  quiet: '--quiet',
  configuration: '-c',
  framework: '-f',
  /** Forwarded to `dotnet run` (same flags as the normal run path in dotnet/commands.ts). */
  lowMemory: ['--disable-build-servers', '-p:UseSharedCompilation=false'] as readonly string[],
  appArgsSeparator: '--',
} as const;

/** Environment for the watch process. DOTNET_WATCH_RESTART_ON_RUDE_EDIT=1 is the documented switch for “always restart on rude edits”. */
export const WATCH_ENV = { language: { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1' }, autoRestart: { DOTNET_WATCH_RESTART_ON_RUDE_EDIT: '1' } } as const;

export type HrState = 'starting' | 'building' | 'ready' | 'applying' | 'needsRestart' | 'error' | 'waiting' | 'stopped';

export const STATE_LABEL: Record<HrState, string> = {
  starting: 'starting',
  building: 'building',
  ready: 'ready',
  applying: 'applying',
  needsRestart: 'needs restart',
  error: 'error',
  waiting: 'waiting for changes',
  stopped: 'stopped',
};

export interface Rule {
  id: string;
  re: RegExp;
  state?: HrState;
  /** Only lines that begin with “dotnet watch” (guards against the application printing the same words). */
  watchOnly: boolean;
  applied?: boolean;
  prompt?: boolean;
  rude?: boolean;
  /** Marks that watch itself reacted to a file change (used by the XAML behavior detection). */
  reaction?: boolean;
  note?: string;
}

/** First match wins. Order matters (e.g. “Waiting for a file to change before restarting” must precede “restarting”). */
export const RULES: readonly Rule[] = [
  { id: 'prompt', re: /Do you want to restart your app/i, state: 'needsRestart', watchOnly: false, prompt: true, rude: true, reaction: true, note: 'Rude edit — restart needed' },
  { id: 'rude', re: /rude edit|restart is needed|Unable to apply hot reload/i, state: 'needsRestart', watchOnly: true, rude: true, reaction: true, note: 'Rude edit — restart needed' },
  { id: 'compileError', re: /\berror\s+(?:CS|BC|XAML|MC|RZ|NETSDK|MSB|NU)\d+\s*:/i, state: 'error', watchOnly: false, note: 'Compilation errors' },
  { id: 'applied', re: /Hot reload of changes succeeded|(?:C#|Razor|XAML|\w+) (?:and \w+ )?changes applied|Hot reload change of type '?\w+'? applied/i, state: 'ready', watchOnly: true, applied: true, reaction: true, note: 'Changes applied' },
  { id: 'hotReloadFailed', re: /Hot reload (?:failed|is not supported|disabled)|Failed to apply|Unable to handle/i, state: 'error', watchOnly: true, reaction: true, note: 'Hot Reload could not apply the change' },
  { id: 'hotReloadEnabled', re: /Hot reload enabled/i, watchOnly: true },
  { id: 'started', re: /\bStarted\b/, state: 'ready', watchOnly: true, note: 'Application started' },
  { id: 'waiting', re: /Waiting for a file to change/i, state: 'waiting', watchOnly: true, note: 'Waiting for a file to change' },
  { id: 'exited', re: /\bExited\b/, state: 'waiting', watchOnly: true, note: 'Application exited' },
  { id: 'fileChanged', re: /\bFile (?:changed|updated|added|deleted)\b/i, state: 'applying', watchOnly: true, reaction: true, note: 'Applying changes' },
  { id: 'building', re: /\bBuild(?:ing)?\b|\bRestarting\b|\bRebuilding\b|\bRestart\b/i, state: 'building', watchOnly: true, reaction: true, note: 'Building' },
];

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const WATCH_PREFIX = /^\s*(?:dotnet\s+)?watch\b/i;
export const isWatchLine = (line: string): boolean => WATCH_PREFIX.test(line);

export interface RuleHit {
  rule: Rule;
  line: string;
  /** File name from “File changed: path.” */
  file?: string;
}

export function classifyWatchLine(raw: string): RuleHit | null {
  const line = raw.replace(ANSI, '');
  if (line.length < 5) return null;
  const watch = WATCH_PREFIX.test(line);
  // Cheap pre-filter: application output that is neither a watch line, an MSBuild error nor the rude-edit prompt.
  if (!watch && line.indexOf('error') < 0 && line.indexOf('restart your app') < 0) return null;
  for (const rule of RULES) {
    if (rule.watchOnly && !watch) continue;
    if (!rule.re.test(line)) continue;
    const file = rule.id === 'fileChanged' ? /File \w+:\s*(.+?)\.?\s*$/i.exec(line)?.[1] : undefined;
    return { rule, line, file };
  }
  return null;
}

/** Strips the “dotnet watch <emoji> ” prefix so the MSBuild diagnostic parser sees `path(line,col): error CSxxxx: …`. */
export const stripWatchPrefix = (line: string): string => line.replace(ANSI, '').replace(/^\s*(?:dotnet\s+)?watch\s+\S+\s+/i, '');

export const XAML_FILE = /\.(?:xaml|axaml|baml)$/i;
export const RELEVANT_FILE = /\.(?:cs|xaml|razor|cshtml|css|js)$/i;

export type XamlBehavior = 'restart' | 'ignore' | 'rebuildOnDemand';

/** What to do after a XAML save: `watchReacted` = dotnet watch itself reacted within the detection window. */
export function xamlAction(behavior: XamlBehavior, watchReacted: boolean): 'none' | 'restart' | 'offer' {
  if (watchReacted || behavior === 'ignore') return 'none';
  return behavior === 'restart' ? 'restart' : 'offer';
}
