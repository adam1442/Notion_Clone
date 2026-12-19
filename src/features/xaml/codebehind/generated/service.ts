import { executeAction } from '@/actions/registry';
import { CancellationTokenSource } from '@/core/async';
import { createLogger } from '@/core/log';
import { DotnetService } from '@/features/dotnet/service';
import type { DotnetCommand } from '@/features/dotnet/commands';
import { useGroups } from '@/features/editor/service/groupsStore';
import { getServerStatus } from '@/features/lsp/stores/statusStore';
import { getRawDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { modelFor } from '@/features/project/projectStore';
import type { ProjectModel } from '@/features/project/types';
import { isPowerSave } from '@/features/resources/powerSave';
import { dirname, join, normalizeKey } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useProjects } from '@/features/project/projectStore';
import type { WpfProject } from '../../project/core/project';
import type { WpfRuntime } from '../../project/runtime/service';
import { classify } from '../filter';
import { ensureRuntime, nameMaps } from '../nameMap';
import { getCodeBehindSettings } from '../settings';
import { restoreCommand, strategies, type GenTarget, type StrategyId } from './commands';
import { inspectGenerated, markVerified, type GeneratedInspection } from './inspect';
import { hasServer, notifyFilesChanged, refreshDiagnostics, reopenProjects, restartServer, waitFor } from './lsNotify';
import { formatIssue, isMarkupBlocker, mergeIssues, parseMsbuildIssues, type MsbuildIssue } from './msbuildDiag';
import { genStatus, type GenSummary } from './status';
import { EditorService } from '@/features/editor/service/EditorService';

const log = createLogger('xaml.generated');

export type RegenReason = 'manual' | 'open' | 'save' | 'diagnostics' | 'restore';
export interface RegenOptions {
  reason: RegenReason;
  /** Any file of the project (defaults to the active editor file, then the first WPF project). */
  path?: string;
}

export interface ProjectCtx {
  rt: WpfRuntime;
  p: WpfProject;
  model?: ProjectModel;
  key: string;
}

export const isWpfModel = (m: ProjectModel | undefined): boolean => !!m && (m.kind === 'wpf' || /^true$/i.test(m.properties.UseWPF ?? '') || /WindowsDesktop/i.test(m.sdk ?? ''));

/** Finds the WPF project for a path (or the active file / first WPF project). Starts the XAML host when needed. */
export async function resolveProject(path?: string): Promise<ProjectCtx | null> {
  const rt = await ensureRuntime();
  if (!rt) return null;
  const active = useGroups.getState().groups[useGroups.getState().focused]?.active ?? undefined;
  let p = path ? await rt.ensureProject(path) : undefined;
  if (!p && active) p = await rt.ensureProject(active);
  if (!p) p = rt.allProjects()[0];
  if (!p) {
    const m = Object.values(useProjects.getState().models).find(isWpfModel);
    if (m) p = await rt.ensureProject(join(dirname(m.path), 'App.xaml.cs'));
  }
  return p ? { rt, p, model: modelFor(p.info.path), key: normalizeKey(p.info.path) } : null;
}

const targetOf = (c: ProjectCtx): GenTarget => {
  const tfms = c.model?.targetFrameworks ?? [];
  const tfm = tfms.length > 1 ? (tfms.find((t) => /-windows/i.test(t)) ?? tfms[0]) : undefined;
  return { csproj: c.p.info.path, configuration: 'Debug', tfm };
};

interface CmdResult {
  code: number | null;
  lines: string[];
  timedOut: boolean;
  cancelled: boolean;
}

async function runCmd(cmd: DotnetCommand, label: string, cwd: string, timeoutMs: number, outer: CancellationTokenSource): Promise<CmdResult> {
  const inner = new CancellationTokenSource();
  outer.token.onCancellationRequested(() => inner.cancel());
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    inner.cancel();
  }, timeoutMs);
  try {
    const h = await DotnetService.exec(cmd, { cwd, label, kind: 'other', maxLines: 2000, token: inner.token });
    const r = await h.done;
    return { code: r.code, lines: h.ring.lines(), timedOut, cancelled: r.cancelled && !timedOut };
  } catch (err) {
    return { code: null, lines: [`failed to start: ${String(err)}`], timedOut, cancelled: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Unresolved (raw, server-reported) diagnostics that belong to XAML-generated names in the open code-behind files of the project. */
export function rawUnresolved(p: WpfProject): number {
  let n = 0;
  for (const m of nameMaps.forProject(p)) {
    const ctx = { names: m.nameSet, className: m.simpleName, paired: true };
    for (const d of getRawDiagnostics(m.csPath)) if (classify(d, ctx)) n++;
  }
  return n;
}

interface Job {
  promise: Promise<GenSummary | null>;
  cts: CancellationTokenSource;
  rerun: boolean;
}
/** MSBuild/NuGet errors that a `dotnet restore` can cure (package absent from the cache, stale assets file, …). */
const isRestoreProblem = (i: MsbuildIssue): boolean => /^(NETSDK1064|NETSDK1004|NETSDK1005|NETSDK1047|NETSDK1085|NU1101|NU1102|NU1103|NU1301)$/i.test(i.code);
const shellQuote = (a: string): string => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
const jobs = new Map<string, Job>();
/** Projects whose last generation failed because of the XAML itself, keyed by a signature of the XAML files (path + mtime). */
const blocked = new Map<string, { sig: string; sum: GenSummary }>();

export const isGenerating = (): boolean => jobs.size > 0;
export function cancelGeneration(): void {
  for (const j of jobs.values()) j.cts.cancel();
}

/** Brings the generated markup-compiler files up to date and makes the language server load them. Single-flight per project. */
export async function regenerate(o: RegenOptions & { forceReload?: boolean }): Promise<GenSummary | null> {
  const s = getCodeBehindSettings();
  const auto = o.reason !== 'manual' && o.reason !== 'restore';
  if (auto && (s.autoSync === 'off' || isPowerSave())) return null;
  const c = await resolveProject(o.path);
  if (!c) {
    if (!auto) notify({ kind: 'info', title: 'XAML code generation', message: 'No WPF project found (needs UseWPF or the WindowsDesktop SDK).', timeoutMs: 4000 });
    return null;
  }
  if (!isWpfModel(c.model) && !c.p.xamlPaths().length) return null;
  const running = jobs.get(c.key);
  if (running) {
    running.rerun = true;
    return running.promise;
  }
  const cts = new CancellationTokenSource();
  const job: Job = { cts, rerun: false, promise: Promise.resolve(null) };
  job.promise = run(c, o, cts)
    .catch((err): GenSummary => ({ at: Date.now(), reason: o.reason, ok: false, verified: false, serverPickedUp: null, escalation: [], message: String(err), durationMs: 0 }))
    .finally(() => {
      jobs.delete(c.key);
      if (job.rerun && !cts.token.isCancellationRequested) void regenerate({ ...o, reason: o.reason === 'manual' ? 'manual' : 'save', forceReload: false });
    });
  jobs.set(c.key, job);
  return job.promise;
}

async function run(c: ProjectCtx, o: RegenOptions & { forceReload?: boolean }, cts: CancellationTokenSource): Promise<GenSummary> {
  const t0 = Date.now();
  const s = getCodeBehindSettings();
  const timeoutMs = s.timeoutSeconds * 1000;
  const cwd = c.p.info.root;
  const output: string[] = [];
  const escalation: string[] = [];
  const target = targetOf(c);
  const flags = DotnetService.flags();
  const summary = (p: Partial<GenSummary>): GenSummary => ({ at: Date.now(), reason: o.reason, ok: false, verified: false, serverPickedUp: null, escalation, message: '', durationMs: Date.now() - t0, ...p });

  genStatus.phase('generating', 'Generating XAML code…', c.key);
  let before = await inspectGenerated(c.rt, c.p);
  if (before.xamls.length === 0) {
    genStatus.phase('idle');
    return summary({ ok: true, verified: true, message: 'No XAML files with x:Class in this project.' });
  }
  const sig = before.xamls.map((x) => `${x.xaml}:${x.xamlMtime}`).join('|');
  const prior = blocked.get(c.key);
  if (prior && prior.sig === sig && o.reason !== 'manual' && o.reason !== 'restore') {
    // Same XAML as the run that failed on it: the markup compiler would fail the same way (and cost 10+ s on a weak machine).
    genStatus.phase('idle');
    return prior.sum;
  }
  blocked.delete(c.key);
  if (before.assets.state !== 'ok' || o.reason === 'restore') {
    genStatus.phase('restoring', 'Restoring packages for XAML code generation…', c.key);
    const r = await runCmd(restoreCommand(target.csproj, flags), 'dotnet restore (XAML code)', cwd, timeoutMs, cts);
    output.push('$ dotnet restore', ...r.lines.slice(-60));
    if (r.code !== 0) escalation.push(`restore exited with ${r.code ?? 'no code'}${r.timedOut ? ' (timeout)' : ''}`);
    if (cts.token.isCancellationRequested) return finish(c, o, summary({ message: 'Cancelled.' }), output, true);
  }

  let used: StrategyId | undefined;
  let after: GeneratedInspection = before;
  let issues: MsbuildIssue[] = [];
  // Pass 0: the strategies. Pass 1 (only when pass 0 failed because a NuGet package is missing from the local cache — NETSDK1064,
  // which `obj/project.assets.json` being "ok" does not reveal): `dotnet restore`, then the strategies once more.
  for (let pass = 0; pass < 2 && !used; pass++) {
  if (pass === 1) {
    if (issues.some(isMarkupBlocker) || !issues.some(isRestoreProblem)) break;
    genStatus.phase('restoring', 'A NuGet package is missing — restoring…', c.key);
    const rr = await runCmd(restoreCommand(target.csproj, flags), 'dotnet restore (missing package)', cwd, timeoutMs, cts);
    output.push('$ dotnet restore', ...rr.lines.slice(-60));
    if (cts.token.isCancellationRequested) return finish(c, o, summary({ message: 'Cancelled.' }), output, true);
    escalation.push(`NuGet package missing from the cache: ran dotnet restore (exit ${rr.code ?? 'none'}) and retried`);
    if (rr.code !== 0) break;
    issues = [];
  }
  for (const st of strategies(target, flags)) {
    if (cts.token.isCancellationRequested) return finish(c, o, summary({ message: 'Cancelled.' }), output, true);
    genStatus.phase('generating', `Generating XAML code… (${st.label})`, c.key);
    const r = await runCmd(st.command, `XAML code: ${st.label}`, cwd, timeoutMs, cts);
    output.push(`$ dotnet ${st.command.args.map(shellQuote).join(' ')}`, ...r.lines.slice(-80));
    after = await inspectGenerated(c.rt, c.p);
    issues = mergeIssues(issues, parseMsbuildIssues(r.lines));
    log.info(`strategy ${st.id}: exit ${r.code}${r.timedOut ? ' (timeout)' : ''}, namesOk=${after.namesOk}`);
    if (after.namesOk) {
      used = st.id;
      break;
    }
    escalation.push(`strategy ${st.id} (${st.label}) did not produce files with all names (exit ${r.code ?? 'none'}${r.timedOut ? ', timeout' : ''})`);
    if (issues.some(isMarkupBlocker)) {
      escalation.push('stopped: the markup compiler reports an error in the XAML itself — a heavier build would fail the same way');
      break;
    }
  }
  }
  if (!used) {
    const blocker = issues.find(isMarkupBlocker);
    if (blocker) {
      const sum = summary({ message: `${formatIssue(blocker)} — fix the XAML; no fields or InitializeComponent can be generated until then.`, issues, blockedByXaml: true });
      blocked.set(c.key, { sig, sum });
      return finish(c, o, sum, output, false);
    }
    const firstErr = issues.find((i) => i.severity === 'error');
    const missingPkg = issues.some(isRestoreProblem);
    const base = missingPkg
      ? 'A NuGet package is missing and could not be restored (offline, or a version that no feed has?). Fix the PackageReference or the NuGet source, then run “Restore NuGet Packages”.'
      : after.files.length ? 'Generated files exist but do not contain every x:Name — see the log.' : 'The markup compiler produced no files (restore/build problem?) — see the log.';
    return finish(c, o, summary({ message: firstErr ? `${base} First error: ${formatIssue(firstErr)}` : base, issues }), output, false);
  }
  for (const x of after.xamls) markVerified(x.xaml, x.xamlMtime);
  genStatus.inspection(c.key, true);

  // --- language server
  genStatus.phase('notifying', 'Notifying the language server…', c.key);
  const changed = after.files.filter((f) => f.mtimeMs >= t0 - 2000 || !before.files.some((b) => b.path === f.path));
  const had = new Set(before.files.map((f) => normalizeKey(f.path)));
  const unresolvedBefore = rawUnresolved(c.p);
  const sent = notifyFilesChanged([
    ...(changed.length ? changed : after.files).map((f) => ({ path: f.path, created: !had.has(normalizeKey(f.path)) })),
    { path: c.p.info.path, created: false },
    ...(after.assets.exists ? [{ path: after.assets.path, created: false }] : []),
  ]);
  let picked: boolean | null = null;
  if (sent && (unresolvedBefore > 0 || o.forceReload)) {
    genStatus.phase('verifying', 'Waiting for the language server…', c.key);
    picked = await waitFor(() => rawUnresolved(c.p) === 0, 15_000);
    if (!picked || o.forceReload) {
      escalation.push('file notifications were not enough');
      if (await reopenProjects()) {
        escalation.push('re-sent project/solution open');
        refreshDiagnostics();
        picked = await waitFor(() => rawUnresolved(c.p) === 0, 20_000);
      }
    }
    if (!picked && s.restartServerIfNeeded) {
      const restarted = await restartServer(false);
      escalation.push(restarted ? 'restarted the language server' : 'restart skipped (cooldown 5 min)');
      if (restarted) {
        await waitFor(() => getServerStatus().state === 'ready', 90_000, 1000);
        await new Promise((r) => setTimeout(r, 6000));
        picked = rawUnresolved(c.p) === 0;
      }
    }
  }
  const msg = used ? `Generated with strategy ${used}.${picked === false ? ' The language server still does not see the generated code; the editor fallback stays active.' : ''}` : '';
  return finish(c, o, summary({ ok: true, verified: true, strategy: used, serverPickedUp: picked, message: msg }), output, false);
}

function finish(c: ProjectCtx, o: RegenOptions, sum: GenSummary, output: string[], cancelled: boolean): GenSummary {
  genStatus.output(output);
  genStatus.result(c.key, sum);
  if (sum.ok) genStatus.phase('idle');
  else {
    genStatus.phase(cancelled ? 'idle' : 'failed', sum.message, c.key);
    if (!cancelled) setTimeout(() => useGenStatusIdle(), 15_000);
  }
  const manual = o.reason === 'manual' || o.reason === 'restore';
  const blocker = sum.issues?.find(isMarkupBlocker);
  const showLog = [
    ...(blocker ? [{ label: `Go to ${blocker.code}`, run: () => void EditorService.openFile(blocker.file.replace(/\\/g, '/'), { line: blocker.line, column: blocker.column }) }] : []),
    { label: 'Show log', run: () => void executeAction('lsp.showProjectLoadInfo') },
  ];
  if (!sum.ok && !cancelled) notify({ kind: 'error', title: 'XAML code generation failed', message: sum.message, actions: showLog, timeoutMs: 0, group: 'project' });
  else if (sum.ok && sum.serverPickedUp === false) notify({ kind: 'warning', title: 'XAML code generated', message: sum.message, actions: showLog, timeoutMs: 10_000, group: 'lsp' });
  else if (sum.ok && manual && hasServer()) notify({ kind: 'success', title: 'XAML code regenerated', message: sum.strategy ? `Strategy ${sum.strategy}${sum.serverPickedUp ? ' — the language server picked it up.' : '.'}` : sum.message, timeoutMs: 4000, group: 'project' });
  return sum;
}

function useGenStatusIdle(): void {
  genStatus.phase('idle');
}

/** Restore packages, regenerate, and force the language server to reload the project. */
export const restoreAndReload = (path?: string): Promise<GenSummary | null> => regenerate({ reason: 'restore', path, forceReload: true });
