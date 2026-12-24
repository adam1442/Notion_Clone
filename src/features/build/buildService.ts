import { Emitter } from '@/core/events';
import { throttle } from '@/core/async';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { useWorkspace } from '@/state/workspace.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { projectService } from '@/features/project/projectService';
import { useProjects } from '@/features/project/projectStore';
import { dotnetCommands, formatCommandLine, type DotnetCommand } from '../dotnet/commands';
import { DotnetService } from '../dotnet/service';
import { getSetting } from '../dotnet/toolSettings';
import type { TaskHandle } from '../dotnet/taskRunner';
import { dirname } from '@/platform/path';
import { clearBuildMarkers, setBuildMarkers, wireBuildMarkers } from './buildMarkers';
import { EMPTY_SUMMARY, getBuildRaw, resetBuildRaw, useBuild } from './buildStore';
import { BuildAccumulator, type BuildDiagnostic, type BuildSummary } from './msbuildParser';

export type BuildKind = 'build' | 'rebuild' | 'clean' | 'restore';
export interface BuildRequest {
  kind: BuildKind;
  scope: 'solution' | 'project';
  /** Absolute path of the solution/project file. */
  target: string;
  title: string;
  configuration?: string;
  framework?: string;
  /** Open the Build window when the build starts (explicit user build). Failures always focus it. */
  reveal?: boolean;
}
export interface BuildResult { ok: boolean; cancelled: boolean; summary: BuildSummary; kind?: BuildKind }

const finished = new Emitter<BuildResult>();
let task: TaskHandle | null = null;
let running = false;

const issueList = (): BuildDiagnostic[] => {
  const all = useBuild.getState().summary.diagnostics.filter((d) => d.file && d.line);
  const errs = all.filter((d) => d.severity === 'error');
  return errs.length ? errs : all.filter((d) => d.severity === 'warning');
};

async function runOne(cmd: DotnetCommand, req: BuildRequest, acc: BuildAccumulator, push: () => void): Promise<number | null> {
  const cwd = dirname(req.target);
  task = await DotnetService.exec(cmd, {
    cwd,
    label: req.title,
    kind: req.kind === 'restore' ? 'restore' : 'build',
    maxLines: getSetting<number>('build.bufferLines'),
    onLine: (line) => {
      getBuildRaw().push(line);
      acc.feed(line);
      push();
    },
  });
  const r = await task.done;
  // A process that could not be started is a failure (not a cancellation): code -1 keeps the pipeline from reporting “cancelled”.
  if (r.error && !r.cancelled) return r.code ?? -1;
  return r.cancelled ? null : r.code;
}

export const BuildService = {
  onDidFinish: finished.event,
  get isRunning(): boolean {
    return running;
  },

  /** Full pipeline: save → clear markers → dotnet (clean/build) → parse → markers → notification. */
  async run(req: BuildRequest): Promise<BuildResult> {
    if (running) {
      notify({ kind: 'warning', title: 'Build already running', message: 'Stop the current build first.', timeoutMs: 2500 });
      return { ok: false, cancelled: false, summary: useBuild.getState().summary };
    }
    running = true;
    wireBuildMarkers();
    await EditorService.saveAll().catch(() => 0);
    clearBuildMarkers();
    const ring = resetBuildRaw(getSetting<number>('build.bufferLines'));
    const flags = DotnetService.flags();
    const opts = { configuration: req.configuration ?? 'Debug', framework: req.framework };
    const cmds: DotnetCommand[] =
      req.kind === 'clean' ? [dotnetCommands.clean(req.target, flags, opts)]
      : req.kind === 'restore' ? [dotnetCommands.restore(req.target, flags)]
      : req.kind === 'rebuild' ? [dotnetCommands.clean(req.target, flags, opts), dotnetCommands.build(req.target, flags, { ...opts, noIncremental: true })]
      : [dotnetCommands.build(req.target, flags, opts)];
    const acc = new BuildAccumulator({ projectOf: (f) => projectService.getProjectForFile(f)?.path });
    const startedAt = Date.now();
    useBuild.setState({ status: 'running', title: req.title, commandLine: cmds.map(formatCommandLine).join('  &&  '), startedAt, endedAt: undefined, summary: EMPTY_SUMMARY, rawVersion: 0, cursor: -1, lastRequest: { kind: req.kind, scope: req.scope, target: req.target, title: req.title } });
    if (req.reveal) useLayout.getState().showToolWindow('build');
    const push = throttle(() => {
      useBuild.setState((s) => ({ summary: acc.snapshot(), rawVersion: s.rawVersion + 1 }));
    }, 120);

    let code: number | null = 0;
    for (const c of cmds) {
      ring.push(`> ${formatCommandLine(c)}`);
      code = await runOne(c, req, acc, push);
      if (code !== 0) break;
    }
    task = null;
    const summary = acc.snapshot();
    const cancelled = code === null;
    const ok = code === 0 && summary.errorCount === 0;
    const endedAt = Date.now();
    summary.elapsedMs ??= endedAt - startedAt;
    useBuild.setState((s) => ({ status: cancelled ? 'cancelled' : ok ? 'succeeded' : 'failed', endedAt, summary, rawVersion: s.rawVersion + 1 }));
    setBuildMarkers(summary.diagnostics);
    running = false;
    if (!ok && !cancelled) {
      useLayout.getState().showToolWindow('build');
      notify({ kind: 'error', title: `${req.title} failed`, message: `${summary.errorCount} error(s), ${summary.warningCount} warning(s)`, timeoutMs: 4000 });
    } else if (ok) {
      notify({ kind: 'success', title: `${req.title} succeeded`, message: summary.warningCount ? `${summary.warningCount} warning(s) · ${((endedAt - startedAt) / 1000).toFixed(1)} s` : `${((endedAt - startedAt) / 1000).toFixed(1)} s`, timeoutMs: 2500 });
    }
    const result = { ok, cancelled, summary, kind: req.kind };
    finished.fire(result);
    return result;
  },

  async stop(): Promise<void> {
    await task?.cancel();
  },

  /** Entry file of the workspace if it is a solution, else the single project. */
  solutionTarget(): string | undefined {
    const ws = useWorkspace.getState();
    const p = useProjects.getState();
    if (p.descriptor?.kind === 'solution' && p.descriptor.entryPath) return p.descriptor.entryPath;
    if (p.descriptor?.kind === 'project' && p.descriptor.entryPath) return p.descriptor.entryPath;
    if (ws.entryFile) return ws.entryFile;
    return p.refs[0]?.path;
  },

  /** Project to build for “Build Project”: explicit → startup → owner of the active file → first project. */
  projectTarget(explicit?: string): string | undefined {
    if (explicit) return explicit;
    const p = useProjects.getState();
    if (p.startupProject) return p.startupProject;
    const active = EditorService.activePath;
    const owner = active ? projectService.getProjectForFile(active)?.path : undefined;
    return owner ?? p.refs[0]?.path;
  },

  buildSolution(kind: BuildKind = 'build'): Promise<BuildResult | null> {
    const t = BuildService.solutionTarget();
    if (!t) return Promise.resolve(notifyNoTarget());
    const names = { build: 'Build', rebuild: 'Rebuild', clean: 'Clean', restore: 'Restore' };
    return BuildService.run({ kind, scope: 'solution', target: t, title: `${names[kind]} Solution`, reveal: true });
  },

  buildProject(kind: BuildKind = 'build', explicit?: string): Promise<BuildResult | null> {
    const t = BuildService.projectTarget(explicit);
    if (!t) return Promise.resolve(notifyNoTarget());
    const names = { build: 'Build', rebuild: 'Rebuild', clean: 'Clean', restore: 'Restore' };
    const base = t.replace(/\\/g, '/').split('/').pop()?.replace(/\.[^.]+$/, '') ?? t;
    return BuildService.run({ kind, scope: 'project', target: t, title: `${names[kind]} ${base}`, reveal: true });
  },

  /** F8 / Shift+F8. */
  navigate(dir: 1 | -1): void {
    const list = issueList();
    if (!list.length) {
      notify({ kind: 'info', title: 'No build errors', timeoutMs: 1500 });
      return;
    }
    const cur = useBuild.getState().cursor;
    const next = (((cur < 0 ? (dir === 1 ? -1 : 0) : cur) + dir) % list.length + list.length) % list.length;
    useBuild.setState({ cursor: next });
    BuildService.open(list[next]);
  },

  open(d: BuildDiagnostic): void {
    if (d.file) void EditorService.openFile(d.file, { line: d.line ?? 1, column: d.column ?? 1 });
  },
};

function notifyNoTarget(): null {
  notify({ kind: 'warning', title: 'Nothing to build', message: 'Open a solution or project first.', timeoutMs: 2500 });
  return null;
}
