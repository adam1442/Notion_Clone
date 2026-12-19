import { platform } from '@/app/services';
import { DotnetService } from '@/features/dotnet/service';
import { startTask, type TaskHandle } from '@/features/dotnet/taskRunner';
import { getSetting as getToolSetting, parseEnvLines } from '@/features/dotnet/toolSettings';
import { getSetting } from '@/features/settings/api';
import { readText } from '@/platform/fsUtils';
import { dirname, join } from '@/platform/path';
import { maskedLine, parseToolVersion, type EfCommand } from './commands';

export interface EfTool {
  available: boolean;
  mode: 'portable' | 'manifest' | 'dotnet' | 'none';
  version?: string;
  /** Executable to start (the portable apphost, or `dotnet`). */
  command: string;
  /** `['ef']` when started through `dotnet`. */
  prefix: string[];
  message?: string;
  /** Whether `migrations list --json` is accepted (probed with --help; undefined = not probed yet). */
  jsonList?: boolean;
  checkedAt: number;
}

const NONE: EfTool = { available: false, mode: 'none', command: 'dotnet', prefix: ['ef'], checkedAt: 0 };

export async function portableDir(): Promise<string> { return join((await platform().system.info()).appDataDir, 'tools', 'dotnet-ef'); }
async function portableExe(): Promise<string> {
  const info = await platform().system.info();
  return join(info.appDataDir, 'tools', 'dotnet-ef', info.os === 'windows' ? 'dotnet-ef.exe' : 'dotnet-ef');
}

/** Environment for every EF child process: stable English output, low-memory friendly MSBuild when the build setting says so. */
export function efEnv(): Record<string, string> {
  const env: Record<string, string> = { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', MSBUILDTERMINALLOGGER: 'off' };
  if (getToolSetting<boolean>('build.lowMemoryMode')) Object.assign(env, { MSBUILDDISABLENODEREUSE: '1', DOTNET_CLI_USE_MSBUILD_SERVER: '0', UseSharedCompilation: 'false' });
  return { ...env, ...parseEnvLines(getToolSetting<string>('dotnet.env')) };
}

async function probe(command: string, args: string[], cwd: string | undefined): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await platform().process.run({ command, args, cwd, env: efEnv(), timeoutMs: 60000 });
    const text = `${r.stdout}\n${r.stderr}`;
    return { ok: r.code === 0 && !!parseToolVersion(r.stdout), text };
  } catch (e) { return { ok: false, text: e instanceof Error ? e.message : String(e) }; }
}

async function hasManifestWithEf(cwd: string): Promise<boolean> {
  const fs = platform().fs;
  let d = cwd;
  for (let i = 0; i < 32; i++) {
    const m = join(d, '.config', 'dotnet-tools.json');
    if (await fs.stat(m)) return /"dotnet-ef"/i.test(await readText(fs, m).catch(() => ''));
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return false;
}

export async function findManifestDir(cwd: string): Promise<string | null> {
  const fs = platform().fs;
  let d = cwd;
  for (let i = 0; i < 32; i++) {
    if (await fs.stat(join(d, '.config', 'dotnet-tools.json'))) return d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

/** Finds a working dotnet-ef (portable folder, then `dotnet ef`) and probes `--json` support. Never throws. */
export async function detectEfTool(cwd: string): Promise<EfTool> {
  const loc = getSetting<string>('ef.toolLocation');
  let tool: EfTool = { ...NONE, checkedAt: Date.now(), message: 'dotnet-ef is not installed.' };
  if (loc !== 'dotnet') {
    const exe = await portableExe();
    if (await platform().fs.stat(exe).catch(() => null)) {
      const r = await probe(exe, ['--version'], cwd);
      if (r.ok) tool = { available: true, mode: 'portable', command: exe, prefix: [], version: parseToolVersion(r.text), checkedAt: Date.now() };
    }
  }
  if (!tool.available && loc !== 'portable') {
    const dotnet = await DotnetService.dotnetPath();
    const r = await probe(dotnet, ['ef', '--version'], cwd);
    if (r.ok) tool = { available: true, mode: (await hasManifestWithEf(cwd)) ? 'manifest' : 'dotnet', command: dotnet, prefix: ['ef'], version: parseToolVersion(r.text), checkedAt: Date.now() };
    else tool.message = /not found|could not execute/i.test(r.text) ? 'dotnet-ef is not installed.' : r.text.split(/\r?\n/).find((l) => l.trim())?.slice(0, 200) ?? tool.message;
  }
  if (tool.available) {
    const command = tool.prefix.length ? await DotnetService.dotnetPath() : tool.command;
    const h = await platform().process.run({ command, args: [...tool.prefix, 'migrations', 'list', '--help'], cwd, env: efEnv(), timeoutMs: 60000 }).catch(() => null);
    tool.jsonList = h ? /--json\b/.test(`${h.stdout}\n${h.stderr}`) : undefined;
  }
  return tool;
}

/** Installs dotnet-ef: portable (`--tool-path`, preferred) or local manifest (`dotnet new tool-manifest` + `dotnet tool install`). */
export async function installEfTool(mode: 'portable' | 'manifest', cwd: string, update: boolean, onLine: (l: string) => void): Promise<{ ok: boolean; message: string }> {
  const dotnet = await DotnetService.dotnetPath();
  const version = getSetting<string>('ef.toolVersion').trim();
  const run = async (args: string[], dir: string): Promise<number | null> => {
    onLine(`> dotnet ${args.join(' ')}`);
    const h = startTask({ command: dotnet, args, cwd: dir, env: efEnv(), label: `dotnet ${args.slice(0, 2).join(' ')}`, kind: 'dotnet', maxLines: 2000, onLine: (l) => onLine(l) });
    return (await h.done).code;
  };
  const verb = update ? 'update' : 'install';
  const ver = version ? ['--version', version] : [];
  if (mode === 'portable') {
    const dir = await portableDir();
    await platform().fs.mkdir(dir, true);
    let code = await run(['tool', verb, 'dotnet-ef', '--tool-path', dir, ...ver], cwd);
    if (code !== 0 && !update) code = await run(['tool', 'update', 'dotnet-ef', '--tool-path', dir, ...ver], cwd); // already installed → update
    return code === 0 ? { ok: true, message: `dotnet-ef installed to ${dir}` } : { ok: false, message: 'Installation failed — see the log (NU1202 means: pin an older version in settings).' };
  }
  if (!(await findManifestDir(cwd))) {
    const c = await run(['new', 'tool-manifest'], cwd);
    if (c !== 0) return { ok: false, message: 'Could not create a tool manifest (dotnet new tool-manifest failed).' };
  }
  const code = await run(['tool', verb, 'dotnet-ef', ...ver], cwd);
  return code === 0 ? { ok: true, message: 'dotnet-ef installed in the local tool manifest (.config/dotnet-tools.json).' } : { ok: false, message: 'Installation failed — see the log.' };
}

/** Starts one EF command through the TaskRunner (cancellable, bounded ring buffer, tree-kill). */
export async function spawnEf(tool: EfTool, c: EfCommand, o: { cwd: string; maxLines: number; onLine(line: string): void }): Promise<{ task: TaskHandle; line: string }> {
  const command = tool.prefix.length ? await DotnetService.dotnetPath() : tool.command;
  const line = maskedLine(command, tool.prefix, c);
  const task = startTask({ command, args: [...tool.prefix, ...c.args], cwd: o.cwd, env: efEnv(), label: `dotnet ef ${c.label}`, kind: 'dotnet', maxLines: o.maxLines, onLine: o.onLine });
  return { task, line };
}
