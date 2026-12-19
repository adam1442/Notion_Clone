import { create } from 'zustand';
import { throttle } from '@/core/async';
import { DotnetService } from '@/features/dotnet/service';
import { dotnetCommands } from '@/features/dotnet/commands';
import { LineRing, type TaskHandle } from '@/features/dotnet/taskRunner';
import { splitArgs } from '@/features/dotnet/commands';
import { EditorService } from '@/features/editor/service/EditorService';
import { confirmDialog } from '@/features/project/dialogs';
import { modelByPath, projectForFile } from '@/features/project/pickProject';
import { reloadProject, useProjects } from '@/features/project/projectStore';
import { getSetting, setSetting } from '@/features/settings/api';
import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { ef, parseMigrationsJson, parseMigrationsText, type EfCommand, type EfTarget, type MigrationInfo } from './commands';
import { analyzeEfOutput, type EfGuidance } from './guidance';
import { efCoreVersion, efProjects, findContexts, hasDesignPackage, startupCandidates, type DbContextInfo } from './detect';
import { detectEfTool, installEfTool, spawnEf, type EfTool } from './tool';

export interface EfState {
  project?: string; startup?: string; context?: string; framework: string; configuration: string;
  contexts: DbContextInfo[];
  migrations: MigrationInfo[]; migState: 'idle' | 'loading' | 'ok' | 'error'; migNote?: string;
  tool?: EfTool; toolBusy: boolean;
  running?: string; logVersion: number; guidance: EfGuidance[]; lastExit?: number | null;
  noBuild: boolean; verbose: boolean;
  /** Connection override for Update / Drop. Memory only — never written to settings, history or logs. */
  connection: string;
}

export const useEf = create<EfState>(() => ({ framework: '', configuration: 'Debug', contexts: [], migrations: [], migState: 'idle', toolBusy: false, logVersion: 0, guidance: [], noBuild: getSetting<boolean>('ef.noBuild'), verbose: getSetting<boolean>('ef.verbose'), connection: '' }));

let ring = new LineRing(5000);
let current: TaskHandle | null = null;
export const getEfLog = (): LineRing => ring;
const bump = throttle(() => useEf.setState((s) => ({ logVersion: s.logVersion + 1 })), 120);
const logLine = (l: string): void => { ring.push(l); bump(); };
export const clearEfLog = (): void => { ring.clear(); useEf.setState((s) => ({ logVersion: s.logVersion + 1 })); };
const baseDir = (): string => { const s = useEf.getState(); const p = s.project ?? s.startup; return p ? dirname(p) : '.'; };

export function currentTarget(): EfTarget | null {
  const s = useEf.getState();
  if (!s.project || !s.startup) return null;
  return { project: s.project, startup: s.startup, context: s.context, framework: s.framework || undefined, configuration: s.configuration || undefined, noBuild: s.noBuild, verbose: s.verbose, extra: splitArgs(getSetting<string>('ef.extraArgs')) };
}

/* ------------------------------------------------------------------ selection */

export async function initEf(): Promise<void> {
  const s = useEf.getState();
  if (!s.project) {
    const models = efProjects();
    const saved = getSetting<string>('ef.defaultProject');
    const project = modelByPath(saved)?.path ?? models[0]?.path ?? Object.values(useProjects.getState().models)[0]?.path;
    const cands = startupCandidates();
    const savedStartup = getSetting<string>('ef.defaultStartupProject');
    const startup = modelByPath(savedStartup)?.path ?? modelByPath(useProjects.getState().startupProject)?.path ?? cands.find((m) => m.path === project)?.path ?? cands[0]?.path ?? project;
    useEf.setState({ project, startup });
    await applyStartupFramework();
    await loadContexts();
  }
  if (!useEf.getState().tool) void checkTool();
}

async function applyStartupFramework(): Promise<void> {
  const m = modelByPath(useEf.getState().startup);
  useEf.setState({ framework: m && m.targetFrameworks.length > 1 ? m.targetFrameworks[0] : '' });
}

export async function loadContexts(): Promise<void> {
  const { project } = useEf.getState();
  if (!project) return useEf.setState({ contexts: [], context: undefined });
  const contexts = await findContexts(project);
  const saved = getSetting<string>('ef.defaultContext');
  const cur = useEf.getState().context;
  const context = contexts.find((c) => c.fullName === cur)?.fullName ?? contexts.find((c) => c.fullName === saved)?.fullName ?? (contexts.length === 1 ? contexts[0].fullName : undefined);
  useEf.setState({ contexts, context });
}

export async function setProject(path: string): Promise<void> {
  useEf.setState({ project: path, context: undefined, migrations: [], migState: 'idle' });
  setSetting('ef.defaultProject', path, 'workspace');
  await loadContexts();
}
export async function setStartup(path: string): Promise<void> {
  useEf.setState({ startup: path, migrations: [], migState: 'idle' });
  setSetting('ef.defaultStartupProject', path, 'workspace');
  await applyStartupFramework();
}
export function setContext(fullName: string | undefined): void {
  useEf.setState({ context: fullName, migrations: [], migState: 'idle' });
  setSetting('ef.defaultContext', fullName ?? '', 'workspace');
}
export const setOption = (o: Partial<Pick<EfState, 'framework' | 'configuration' | 'noBuild' | 'verbose' | 'connection'>>): void => useEf.setState(o);

/* ------------------------------------------------------------------ tool */

export async function checkTool(): Promise<EfTool> {
  useEf.setState({ toolBusy: true });
  const tool = await detectEfTool(baseDir());
  useEf.setState({ tool, toolBusy: false });
  return tool;
}

export async function installTool(mode: 'portable' | 'manifest', update = false): Promise<boolean> {
  useEf.setState({ toolBusy: true, running: 'Installing dotnet-ef' });
  logLine(`── ${update ? 'Updating' : 'Installing'} dotnet-ef (${mode === 'portable' ? 'portable tool-path' : 'local manifest'}) ──`);
  const r = await installEfTool(mode, mode === 'manifest' ? solutionDir() : baseDir(), update, logLine);
  logLine(r.message);
  useEf.setState({ running: undefined });
  notify({ kind: r.ok ? 'success' : 'error', title: r.ok ? 'dotnet-ef ready' : 'dotnet-ef installation failed', message: r.message, timeoutMs: 6000 });
  await checkTool();
  return r.ok;
}

const solutionDir = (): string => { const d = useProjects.getState().descriptor; return d?.rootDir ?? baseDir(); };

export async function addDesignPackage(): Promise<void> {
  const st = useEf.getState();
  const startup = modelByPath(st.startup);
  if (!startup) return;
  const version = efCoreVersion(modelByPath(st.project) ?? startup);
  logLine(`── Adding Microsoft.EntityFrameworkCore.Design${version ? ' ' + version : ''} to ${startup.name} ──`);
  useEf.setState({ running: 'Adding Design package' });
  const h = await DotnetService.exec(dotnetCommands.addPackage(startup.path, 'Microsoft.EntityFrameworkCore.Design', { version }), { cwd: dirname(startup.path), kind: 'nuget', label: 'Add EF Design package', onLine: logLine });
  const r = await h.done;
  useEf.setState({ running: undefined });
  await reloadProject(startup.path).catch(() => undefined);
  notify({ kind: r.code === 0 ? 'success' : 'error', title: r.code === 0 ? 'Design package added' : 'Could not add the Design package', message: r.code === 0 ? startup.name : 'See the log in the Entity Framework window.', timeoutMs: 5000 });
  useEf.setState((s) => ({ logVersion: s.logVersion + 1 }));
}

export async function addProviderPackage(id: string): Promise<void> {
  const m = modelByPath(useEf.getState().project);
  if (!m) return;
  const version = efCoreVersion(m);
  useEf.setState({ running: `Adding ${id}` });
  const h = await DotnetService.exec(dotnetCommands.addPackage(m.path, id, { version }), { cwd: dirname(m.path), kind: 'nuget', label: `Add ${id}`, onLine: logLine });
  const r = await h.done;
  useEf.setState({ running: undefined });
  await reloadProject(m.path).catch(() => undefined);
  notify({ kind: r.code === 0 ? 'success' : 'error', title: r.code === 0 ? `${id} added` : `Could not add ${id}`, timeoutMs: 4000 });
}

/* ------------------------------------------------------------------ command runner */

export const designPackageMissing = (): boolean => { const m = modelByPath(useEf.getState().startup); return !!m && !hasDesignPackage(m); };
export const cancelEf = async (): Promise<void> => { await current?.cancel(); };

async function snapshotMigrationFiles(outDir?: string): Promise<void> {
  const st = useEf.getState();
  if (!st.project || !getSetting<boolean>('ef.snapshotBeforeChange')) return;
  const root = join(dirname(st.project), outDir || getSetting<string>('ef.migrationsDir') || 'Migrations');
  const files: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    for (const e of await platform().fs.readDir(dir).catch(() => [])) {
      if (e.kind === 'dir' && depth < 2) await walk(e.path, depth + 1);
      else if (e.kind !== 'dir' && /\.cs$/i.test(e.name) && files.length < 80) files.push(e.path);
    }
  };
  await walk(root, 0);
  if (!files.length) return;
  try { await (await import('@/features/history/service')).snapshotPaths(files, 'before', { label: 'Before Entity Framework command' }); }
  catch { notify({ kind: 'warning', title: 'Local History snapshot failed', message: 'Continuing without a snapshot.', timeoutMs: 3000 }); }
}

export interface RunResult { ok: boolean; lines: string[] }

/** Runs one `dotnet ef` command: log, cancellation, guidance, snapshot (for file-changing commands) and list refresh afterwards. */
export async function runEf(c: EfCommand, o: { snapshotDir?: string; quiet?: boolean } = {}): Promise<RunResult> {
  if (useEf.getState().running) { notify({ kind: 'info', title: 'An Entity Framework command is already running', timeoutMs: 2500 }); return { ok: false, lines: [] }; }
  const tool = useEf.getState().tool?.available ? useEf.getState().tool as EfTool : await checkTool();
  if (!tool.available) { useEf.setState({ guidance: analyzeEfOutput(['Could not execute because the specified command or file was not found']) }); return { ok: false, lines: [] }; }
  if (c.modifies) await snapshotMigrationFiles(o.snapshotDir);
  ring = ring.max === getSetting<number>('ef.logLines') ? ring : new LineRing(getSetting<number>('ef.logLines') || 5000);
  const lines: string[] = [];
  useEf.setState({ running: c.label, guidance: [], lastExit: undefined });
  const { task, line } = await spawnEf(tool, c, { cwd: baseDir(), maxLines: 2000, onLine: (l) => { if (lines.length < 4000) lines.push(l); if (!o.quiet) logLine(l); } });
  current = task;
  if (!o.quiet) logLine(`> ${line}`);
  const r = await task.done;
  current = null;
  const ok = r.code === 0 && !r.error;
  if (!o.quiet) logLine(r.cancelled ? '— cancelled —' : `— exit code ${r.code ?? 'n/a'} (${(r.durationMs / 1000).toFixed(1)} s) —`);
  useEf.setState({ running: undefined, lastExit: r.code, guidance: ok ? [] : analyzeEfOutput(lines) });
  useEf.setState((s) => ({ logVersion: s.logVersion + 1 }));
  if (ok && c.modifies) void refreshMigrations();
  return { ok, lines };
}

export async function refreshMigrations(): Promise<void> {
  const t = currentTarget();
  if (!t) return;
  useEf.setState({ migState: 'loading', migNote: undefined });
  const tool = useEf.getState().tool?.available ? (useEf.getState().tool as EfTool) : await checkTool();
  const r = await runEf(ef.list(t, !!tool.jsonList), { quiet: true });
  if (!r.ok) {
    r.lines.slice(-30).forEach(logLine);
    useEf.setState({ migState: 'error', migNote: 'Could not list migrations — see the log.' });
    return;
  }
  const list = (tool.jsonList ? parseMigrationsJson(r.lines) : null) ?? parseMigrationsText(r.lines);
  const known = list.some((m) => m.applied !== undefined);
  useEf.setState({ migrations: list, migState: 'ok', migNote: list.length === 0 ? 'No migrations yet.' : known ? undefined : 'Applied/pending state is unavailable (no database connection or older tool).' });
}

/* ------------------------------------------------------------------ actions */

export async function findMigrationFile(name: string): Promise<string | undefined> {
  const st = useEf.getState();
  if (!st.project) return undefined;
  const re = new RegExp(`^\\d{8,}_${name}\\.cs$`);
  const best: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    for (const e of await platform().fs.readDir(dir).catch(() => [])) {
      if (e.kind === 'dir') { if (depth < 3 && !/^(bin|obj|\.git)$/i.test(e.name)) await walk(e.path, depth + 1); }
      else if (re.test(e.name)) best.push(e.path);
    }
  };
  await walk(join(dirname(st.project), getSetting<string>('ef.migrationsDir') || 'Migrations'), 0);
  if (!best.length) await walk(dirname(st.project), 0);
  return best.sort().pop();
}

export async function addMigration(name: string, o: { outputDir?: string; namespace?: string }): Promise<void> {
  const t = currentTarget();
  if (!t) return;
  const r = await runEf(ef.add(t, name, o), { snapshotDir: o.outputDir });
  if (r.ok) {
    const f = await findMigrationFile(name);
    if (f) await EditorService.openFile(f);
    notify({ kind: 'success', title: `Migration “${name}” added`, message: f ? 'Review the generated Up/Down methods.' : undefined, timeoutMs: 4000 });
  }
}

export async function removeLastMigration(): Promise<void> {
  const t = currentTarget();
  const last = useEf.getState().migrations.at(-1);
  if (!t) return;
  let force = false;
  if (last?.applied) {
    const yes = await confirmDialog({ title: 'The last migration is applied to the database', message: `“${last.name}” is already applied. Removing it with --force reverts it in the database first (data in the affected tables may be lost).`, confirmLabel: 'Revert and remove' });
    if (!yes) return;
    force = true;
  } else if (getSetting<boolean>('ef.confirmDestructive') && !(await confirmDialog({ title: 'Remove the last migration?', message: `${last ? `“${last.name}” and its Designer file` : 'The last migration'} will be deleted and the model snapshot rolled back. A Local History snapshot is taken first.`, confirmLabel: 'Remove' }))) return;
  await runEf(ef.remove(t, force));
}

export async function updateDatabase(target?: string): Promise<void> {
  const t = currentTarget();
  if (!t) return;
  const conn = useEf.getState().connection.trim() || undefined;
  if (getSetting<boolean>('ef.confirmDestructive') && !(await confirmDialog({ title: 'Update the database?', message: `Applies ${target ? `migrations up to “${target}”` : 'all pending migrations'} to ${conn ? 'the database of the connection override' : 'the configured database'}. ${target === '0' ? 'Target 0 reverts ALL migrations (data loss).' : ''}`, confirmLabel: 'Update' }))) return;
  await runEf(ef.update(t, target, conn));
}

/** Drop database: two separate confirmations, always (not governed by ef.confirmDestructive). */
export async function dropDatabase(): Promise<void> {
  const t = currentTarget();
  if (!t) return;
  const conn = useEf.getState().connection.trim() || undefined;
  const target = conn ? 'the database of the connection override' : `the database configured for ${t.context ?? 'the DbContext'}`;
  if (!(await confirmDialog({ title: 'Drop database?', message: `This permanently deletes ${target}, including ALL data. It cannot be undone.`, confirmLabel: 'Continue…' }))) return;
  if (!(await confirmDialog({ title: 'Really drop the database?', message: `Last chance: ${target} will be dropped now.`, confirmLabel: 'Drop database' }))) return;
  await runEf(ef.drop(t, conn));
}

export async function generateScript(o: { from?: string; to?: string; idempotent: boolean; output?: string; noTransactions?: boolean }): Promise<void> {
  const t = currentTarget();
  if (!t) return;
  const r = await runEf(ef.script(t, o));
  if (r.ok && o.output) {
    const open = await confirmDialog({ title: 'Script generated', message: o.output, confirmLabel: 'Open script' });
    if (open) await EditorService.openFile(o.output);
  }
}

export const activeFileProject = (): string | undefined => { const f = EditorService.activePath; return f ? projectForFile(f)?.path : undefined; };
