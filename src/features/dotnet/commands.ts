/**
 * Pure `dotnet` command-line builders (no platform access → unit-self-checked on `#/dev/dotnet` and in Node).
 *
 * Output stability: `-nologo` + `-tl:off` (MSBuild terminal logger off) + `-consoleloggerparameters:ForceNoAlign`
 * keep the output line-oriented and parseable by `MsbuildOutputParser`. `MSBUILDTERMINALLOGGER=off` is also set in the
 * environment so that sub-commands which do not accept `-tl` (e.g. `dotnet run`) behave the same.
 */
export type Verbosity = 'quiet' | 'minimal' | 'normal' | 'detailed' | 'diagnostic';

export interface BuildFlags {
  verbosity: Verbosity;
  /** Low-memory mode: no resident build servers / node reuse / shared compilation, limited parallelism. */
  lowMemory: boolean;
  maxCpu: number;
  /** Extra raw MSBuild arguments (already split). */
  extra: string[];
}

export const DEFAULT_FLAGS: BuildFlags = { verbosity: 'minimal', lowMemory: true, maxCpu: 1, extra: [] };

export interface DotnetCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
}

const VERB: Record<Verbosity, string> = { quiet: 'q', minimal: 'm', normal: 'n', detailed: 'd', diagnostic: 'diag' };

/** Splits a command-line fragment honouring double quotes. */
export function splitArgs(text: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1] !== undefined ? m[1].replace(/\\"/g, '"') : (m[2] ?? m[3]));
  return out;
}

/** Quotes an argument for display / shell pasting (display only — spawn receives the raw array). */
export function quoteArg(a: string): string {
  return /[\s"&|<>^;]/.test(a) || a === '' ? `"${a.replace(/"/g, '\\"')}"` : a;
}

export function formatCommandLine(c: Pick<DotnetCommand, 'command' | 'args'>): string {
  return [c.command, ...c.args].map(quoteArg).join(' ');
}

const BASE_ENV: Record<string, string> = { MSBUILDTERMINALLOGGER: 'off', DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en' };

function msbuildFlags(f: BuildFlags, o: { summary: boolean; tl?: boolean; nologo?: boolean }): string[] {
  const a: string[] = [];
  if (o.nologo !== false) a.push('-nologo');
  if (o.tl !== false) a.push('-tl:off');
  a.push(`-consoleloggerparameters:${o.summary ? '' : 'NoSummary;'}ForceNoAlign`);
  a.push(`-v:${VERB[f.verbosity]}`);
  if (f.lowMemory) a.push('--disable-build-servers', '-nodeReuse:false', '-p:UseSharedCompilation=false', `-m:${Math.max(1, Math.floor(f.maxCpu))}`);
  a.push(...f.extra);
  return a;
}

const cmd = (args: string[], env: Record<string, string> = {}): DotnetCommand => ({ command: 'dotnet', args, env: { ...BASE_ENV, ...env } });

export interface BuildOpts { configuration?: string; framework?: string; noRestore?: boolean; noIncremental?: boolean; output?: string; properties?: Record<string, string> }

const common = (o: BuildOpts): string[] => {
  const a: string[] = [];
  if (o.configuration) a.push('-c', o.configuration);
  if (o.framework) a.push('-f', o.framework);
  if (o.output) a.push('-o', o.output);
  if (o.noRestore) a.push('--no-restore');
  if (o.noIncremental) a.push('--no-incremental');
  for (const [k, v] of Object.entries(o.properties ?? {})) a.push(`-p:${k}=${v}`);
  return a;
};

export const dotnetCommands = {
  restore: (target: string, f: BuildFlags): DotnetCommand => cmd(['restore', target, ...msbuildFlags(f, { summary: false })]),
  /** Build keeps the summary (“Build succeeded”, “Time Elapsed”) because the parser reads it. */
  build: (target: string, f: BuildFlags, o: BuildOpts = {}): DotnetCommand => cmd(['build', target, ...common(o), ...msbuildFlags(f, { summary: true })]),
  clean: (target: string, f: BuildFlags, o: Pick<BuildOpts, 'configuration' | 'framework'> = {}): DotnetCommand => cmd(['clean', target, ...common(o), ...msbuildFlags(f, { summary: false })]),
  test: (target: string, f: BuildFlags, o: BuildOpts & { filter?: string; trxFile?: string; resultsDir?: string; noBuild?: boolean } = {}): DotnetCommand => {
    const a = ['test', target, ...common(o)];
    if (o.noBuild) a.push('--no-build');
    if (o.filter) a.push('--filter', o.filter);
    if (o.trxFile) a.push('--logger', `trx;LogFileName=${o.trxFile}`);
    if (o.resultsDir) a.push('--results-directory', o.resultsDir);
    return cmd([...a, ...msbuildFlags(f, { summary: false })]);
  },
  listTests: (target: string, f: BuildFlags, o: BuildOpts = {}): DotnetCommand => cmd(['test', target, ...common(o), '--list-tests', ...msbuildFlags(f, { summary: false })]),
  publish: (target: string, f: BuildFlags, o: BuildOpts & { runtime?: string; selfContained?: boolean } = {}): DotnetCommand => {
    const a = ['publish', target, ...common(o)];
    if (o.runtime) a.push('-r', o.runtime);
    if (o.selfContained !== undefined) a.push(o.selfContained ? '--self-contained' : '--no-self-contained');
    return cmd([...a, ...msbuildFlags(f, { summary: false })]);
  },
  /** `dotnet run` builds incrementally and applies launchSettings/env consistently, so we never re-implement that. */
  run: (
    project: string,
    f: BuildFlags,
    o: { configuration?: string; framework?: string; launchProfile?: string; noLaunchProfile?: boolean; noBuild?: boolean; args?: string[]; env?: Record<string, string> } = {},
  ): DotnetCommand => {
    const a = ['run', '--project', project];
    if (o.configuration) a.push('-c', o.configuration);
    if (o.framework) a.push('-f', o.framework);
    if (o.launchProfile) a.push('--launch-profile', o.launchProfile);
    else if (o.noLaunchProfile) a.push('--no-launch-profile');
    if (o.noBuild) a.push('--no-build');
    a.push(`-v:${VERB[f.verbosity === 'quiet' ? 'quiet' : 'minimal']}`);
    if (f.lowMemory) a.push('--disable-build-servers', '-p:UseSharedCompilation=false');
    if (o.args?.length) a.push('--', ...o.args);
    return cmd(a, o.env);
  },
  new: (template: string, o: { name?: string; output?: string; framework?: string; language?: string; force?: boolean; extra?: string[] } = {}): DotnetCommand => {
    const a = ['new', template];
    if (o.name) a.push('-n', o.name);
    if (o.output) a.push('-o', o.output);
    if (o.framework) a.push('-f', o.framework);
    if (o.language) a.push('-lang', o.language);
    if (o.force) a.push('--force');
    return cmd([...a, ...(o.extra ?? [])]);
  },
  newList: (): DotnetCommand => cmd(['new', 'list']),
  slnAdd: (sln: string, projects: string[], inRoot = false): DotnetCommand => cmd(['sln', sln, 'add', ...projects, ...(inRoot ? ['--in-root'] : [])]),
  addPackage: (project: string, id: string, o: { version?: string; prerelease?: boolean; source?: string; noRestore?: boolean; framework?: string } = {}): DotnetCommand => {
    const a = ['add', project, 'package', id];
    if (o.version) a.push('--version', o.version);
    else if (o.prerelease) a.push('--prerelease');
    if (o.source) a.push('--source', o.source);
    if (o.framework) a.push('--framework', o.framework);
    if (o.noRestore) a.push('--no-restore');
    return cmd(a);
  },
  removePackage: (project: string, id: string): DotnetCommand => cmd(['remove', project, 'package', id]),
  listOutdated: (target: string, o: { prerelease?: boolean; source?: string } = {}): DotnetCommand =>
    cmd(['list', target, 'package', '--outdated', '--format', 'json', ...(o.prerelease ? ['--include-prerelease'] : []), ...(o.source ? ['--source', o.source] : [])]),
  info: (): DotnetCommand => cmd(['--info']),
  listSdks: (): DotnetCommand => cmd(['--list-sdks']),
  listRuntimes: (): DotnetCommand => cmd(['--list-runtimes']),
};
