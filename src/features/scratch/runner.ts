import { create } from 'zustand';
import { platform } from '@/app/services';
import { throttle } from '@/core/async';
import { join, dirname, basename, normalizeKey } from '@/platform/path';
import { exists, writeText } from '@/platform/fsUtils';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';
import { EditorService } from '@/features/editor/service/EditorService';
import { stripAnsi } from '../run/ansi';
import { highestSdk, parseSdks } from '../dotnet/dotnetInfo';
import { fnv1a } from '../decompile/cache';
import { buildCsproj, parseDiagnostic, parseDirectives, stripDirectives, UTF8_INIT, type ScratchDiagnostic } from './kinds';
import { recordRun } from './store';
import { clearExtraProblems, setExtraProblems } from '../problems/extra';
import type { Problem } from '../problems/model';

const SCRATCH_OWNER = 'scratch';
const scratchProblems: Problem[] = [];

export type Strategy = 'A' | 'B';
export type RunState = 'idle' | 'running' | 'done' | 'failed' | 'cancelled';

interface ConsoleState { path?: string; state: RunState; strategy?: Strategy; startedAt?: number; exitCode?: number | null; runId?: string; version: number; diagnostics: ScratchDiagnostic[]; note?: string }
export const useScratchConsole = create<ConsoleState>(() => ({ state: 'idle', version: 0, diagnostics: [] }));

const MAX_LINES = 1500;
let lines: string[] = [];
export const consoleLines = (): readonly string[] => lines;
const bump = throttle(() => useScratchConsole.setState((s) => ({ version: s.version + 1 })), 100);

const run = (args: string[], cwd?: string, timeoutMs = 30000): Promise<{ code: number | null; stdout: string; stderr: string }> =>
  platform().process.run({ command: 'dotnet', args, cwd, timeoutMs });

let cacheRoot: string | null = null;
async function scratchCache(): Promise<string> {
  cacheRoot ??= join((await platform().system.info()).appDataDir, 'cache', 'scratch');
  await platform().fs.mkdir(cacheRoot, true);
  return cacheRoot;
}

let fileBased: { version: string; ok: boolean } | null = null;
/** Strategy B needs `dotnet run file.cs` (SDK 10+). Never assumed: the version is read and a tiny probe program is run once per SDK version. */
export async function fileBasedSupported(force = false): Promise<{ ok: boolean; reason: string }> {
  const v = await run(['--version'], undefined, 15000).catch(() => null);
  const version = v?.code === 0 ? v.stdout.trim().split(/\r?\n/)[0] : '';
  if (!version) return { ok: false, reason: 'dotnet was not found.' };
  if (!force && fileBased?.version === version) return { ok: fileBased.ok, reason: fileBased.ok ? `SDK ${version}: file-based apps verified.` : `SDK ${version}: probe failed.` };
  const stored = force ? undefined : await platform().store.get<boolean>(`scratch.fileBased:${version}`).catch(() => undefined);
  if (stored !== undefined) { fileBased = { version, ok: stored }; return { ok: stored, reason: `SDK ${version} (cached probe).` }; }
  if (Number.parseInt(version, 10) < 10) { fileBased = { version, ok: false }; return { ok: false, reason: `SDK ${version} is older than 10 (no “dotnet run file.cs”).` }; }
  const dir = join(await scratchCache(), '_probe');
  await platform().fs.mkdir(dir, true);
  await writeText(platform().fs, join(dir, 'probe.cs'), 'System.Console.Write("kk-probe-ok");\n');
  const r = await run(['run', 'probe.cs'], dir, 180000).catch(() => null);
  const ok = !!r && r.code === 0 && r.stdout.includes('kk-probe-ok');
  fileBased = { version, ok };
  await platform().store.set(`scratch.fileBased:${version}`, ok).catch(() => undefined);
  return { ok, reason: ok ? `SDK ${version}: file-based apps verified.` : `SDK ${version}: “dotnet run probe.cs” failed — ${(r?.stderr ?? '').trim().split(/\r?\n/)[0] ?? 'no output'}` };
}

async function chooseTfm(): Promise<string> {
  const forced = getSetting<string>('scratch.targetFramework').trim();
  if (forced) return forced;
  const r = await run(['--list-sdks'], undefined, 15000).catch(() => null);
  const best = r ? highestSdk(parseSdks(r.stdout), true) ?? highestSdk(parseSdks(r.stdout)) : undefined;
  return best ? `net${best.major}.0` : 'net8.0';
}

export async function chooseStrategy(): Promise<{ strategy: Strategy; why: string }> {
  const pref = getSetting<string>('scratch.strategy');
  if (pref === 'A') return { strategy: 'A', why: 'Strategy A (generated project) selected in settings.' };
  const b = await fileBasedSupported();
  if (pref === 'B') return b.ok ? { strategy: 'B', why: b.reason } : { strategy: 'A', why: `Strategy B unavailable (${b.reason}) — using A.` };
  return b.ok ? { strategy: 'B', why: b.reason } : { strategy: 'A', why: `${b.reason} Using strategy A.` };
}

const push = (l: string): void => { lines.push(stripAnsi(l)); if (lines.length > MAX_LINES) lines = lines.slice(-MAX_LINES); };
const note = (l: string): void => { push(l); bump(); };

export async function runScratch(path: string): Promise<void> {
  const cur = useScratchConsole.getState();
  if (cur.state === 'running') return void notify({ kind: 'info', title: 'A scratch is already running', message: 'Stop it first (Run ▸ Stop Scratch).', timeoutMs: 3000 });
  await EditorService.saveAll();
  const { useLayout } = await import('@/state/layout.store');
  lines = [];
  scratchProblems.length = 0;
  clearExtraProblems(SCRATCH_OWNER);
  useScratchConsole.setState({ path, state: 'running', startedAt: Date.now(), exitCode: undefined, diagnostics: [], version: 0, note: undefined });
  if (getSetting<boolean>('scratch.showConsole')) useLayout.getState().showToolWindow('scratchConsole');
  const fs = platform().fs;
  try {
    const source = (await import('@/platform/fsUtils')).readText(fs, path);
    const text = await source;
    const { strategy, why } = await chooseStrategy();
    note(`# ${why}`);
    const lowMem = getSetting<boolean>('scratch.lowMemory');
    let cmdArgs: string[]; let cwd: string;
    if (strategy === 'B') {
      cwd = dirname(path);
      cmdArgs = ['run', basename(path)];
    } else {
      const dir = join(await scratchCache(), fnv1a(normalizeKey(path)));
      await fs.mkdir(dir, true);
      const d = parseDirectives(text);
      await writeText(fs, join(dir, 'Scratch.csproj'), buildCsproj(await chooseTfm(), d, lowMem));
      await writeText(fs, join(dir, 'Program.cs'), stripDirectives(text));
      if (getSetting<boolean>('scratch.utf8Console')) await writeText(fs, join(dir, 'ScratchInit.cs'), UTF8_INIT);
      else if (await exists(fs, join(dir, 'ScratchInit.cs'))) await fs.remove(join(dir, 'ScratchInit.cs')).catch(() => undefined);
      cwd = dirname(path);
      cmdArgs = ['run', '--project', join(dir, 'Scratch.csproj'), '--no-launch-profile', ...(lowMem ? ['--disable-build-servers', '-p:UseSharedCompilation=false'] : [])];
    }
    const started = Date.now();
    const { startCustomRun } = await import('../run/runService');
    const id = startCustomRun({
      key: `scratch:${normalizeKey(path)}`, title: `Scratch ${basename(path)}`, command: 'dotnet', args: cmdArgs, cwd, env: { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1' }, commandLine: `dotnet ${cmdArgs.join(' ')}`,
      onLine: (l) => {
        push(l);
        const diag = parseDiagnostic(l);
        if (diag && useScratchConsole.getState().diagnostics.length < 200) {
          const mine = !diag.file || basename(diag.file) === 'Program.cs' || basename(diag.file) === basename(path);
          useScratchConsole.setState((s) => ({ diagnostics: [...s.diagnostics, mine ? diag : { ...diag, line: undefined }] }));
          if (mine && diag.line && scratchProblems.length < 200) {
            scratchProblems.push({ id: `s:${scratchProblems.length}`, source: 'scratch', severity: diag.severity, code: diag.code, message: diag.message, path, line: diag.line, column: diag.column ?? 1 });
            setExtraProblems(SCRATCH_OWNER, path, scratchProblems);
          }
        }
        bump();
      },
      onEnd: (r) => {
        const state: RunState = r.cancelled ? 'cancelled' : r.code === 0 ? 'done' : 'failed';
        useScratchConsole.setState((s) => ({ state, exitCode: r.code, version: s.version + 1 }));
        void recordRun(path, { at: started, code: r.code, ms: Date.now() - started, strategy });
        void gcScratchCache();
      },
    });
    useScratchConsole.setState({ strategy, runId: id });
  } catch (e) {
    note(`Failed to start: ${e instanceof Error ? e.message : String(e)}`);
    useScratchConsole.setState({ state: 'failed' });
  }
}

export async function stopScratch(): Promise<void> {
  const id = useScratchConsole.getState().runId;
  if (!id || useScratchConsole.getState().state !== 'running') return;
  const { RunService } = await import('../run/runService');
  await RunService.stop(id);
}

interface Dir { path: string; mtimeMs: number }
async function sizeOf(dir: string, depth = 0, budget = { n: 20000 }): Promise<number> {
  if (depth > 7 || budget.n <= 0) return 0;
  let total = 0;
  for (const e of await platform().fs.readDir(dir).catch(() => [])) {
    budget.n--;
    total += e.kind === 'dir' ? await sizeOf(e.path, depth + 1, budget) : e.size;
  }
  return total;
}

/** Temp project folders: delete the least recently used when over the count or size cap (never the one that is running). */
export async function gcScratchCache(): Promise<number> {
  const root = await scratchCache();
  const dirs: Dir[] = (await platform().fs.readDir(root).catch(() => [])).filter((e) => e.kind === 'dir' && e.name !== '_probe').map((e) => ({ path: e.path, mtimeMs: e.mtimeMs })).sort((a, b) => b.mtimeMs - a.mtimeMs);
  const maxDirs = getSetting<number>('scratch.cacheMaxProjects');
  const maxBytes = getSetting<number>('scratch.cacheMaxMb') * 1048576;
  let removed = 0; let total = 0;
  for (let i = 0; i < dirs.length; i++) {
    const size = await sizeOf(dirs[i].path);
    total += size;
    if (i >= maxDirs || total > maxBytes) { await platform().fs.remove(dirs[i].path, { recursive: true }).then(() => removed++).catch(() => undefined); }
  }
  return removed;
}

export async function clearScratchCache(): Promise<void> {
  const root = await scratchCache();
  await platform().fs.remove(root, { recursive: true }).catch(() => undefined);
  fileBased = null;
}
