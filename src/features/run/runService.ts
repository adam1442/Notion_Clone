import { create } from 'zustand';
import { platform } from '@/app/services';
import { throttle } from '@/core/async';
import { uid } from '@/core/ids';
import { dirname } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { BuildService } from '../build/buildService';
import { dotnetCommands, formatCommandLine, splitArgs } from '../dotnet/commands';
import { DotnetService } from '../dotnet/service';
import { startTask, LineRing, type TaskHandle } from '../dotnet/taskRunner';
import { getSetting, parseEnvLines } from '../dotnet/toolSettings';
import { modelFor } from '../project/projectStore';
import { allConfigs, configById, selectedConfig, useRunConfigs, type RunConfig } from './configStore';
import { detectServerUrl } from './logLinks';
import { tapRunEnd, tapRunLine, tapRunStart } from '../bindingErrors/tap';
import { buildWatchPlan, readWatchOptions } from '../hotreload/plan';

export type RunStatus = 'building' | 'running' | 'finished' | 'failed' | 'stopped';

export interface RunSessionMeta {
  id: string;
  configId: string;
  title: string;
  status: RunStatus;
  startedAt: number;
  endedAt?: number;
  exitCode?: number | null;
  pid?: number;
  url?: string;
  commandLine: string;
  /** Bumped (throttled) when the ring changed. */
  version: number;
  pinned: boolean;
  /** Started through `dotnet watch` (Hot Reload run mode). */
  hotReload?: boolean;
}

interface RunsState {
  sessions: RunSessionMeta[];
  activeId?: string;
}
export const useRuns = create<RunsState>(() => ({ sessions: [] }));

const rings = new Map<string, LineRing>();
const tasks = new Map<string, TaskHandle>();
const EMPTY_RING = new LineRing(1);

export const getRunRing = (id: string): LineRing => rings.get(id) ?? EMPTY_RING;
export const isActiveStatus = (s: RunStatus): boolean => s === 'building' || s === 'running';

const patch = (id: string, p: Partial<RunSessionMeta>): void => useRuns.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

export interface RunPlan {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd: string;
  commandLine: string;
  projectPath?: string;
  /** Build the project first (shown in the Build window) and then pass --no-build. */
  prebuild: boolean;
}

/** Turns a configuration into a process invocation. `dotnet run` is used for project configs (incremental build, consistent launch-settings/env handling). */
export async function planRun(c: RunConfig, hot = false): Promise<RunPlan> {
  const env = { ...parseEnvLines(c.env ?? '') };
  if (c.urls?.trim()) env.ASPNETCORE_URLS = c.urls.trim();
  const args = splitArgs(c.args ?? '');
  if (c.exePath && (c.type === 'dotnet-exe' || c.type === 'launch-profile')) {
    const cwd = c.cwd?.trim() || dirname(c.exePath);
    return { command: c.exePath, args, env, cwd, commandLine: formatCommandLine({ command: c.exePath, args }), prebuild: false };
  }
  if (!c.projectPath) throw new Error(`Configuration “${c.name}” has no project.`);
  if (hot) {
    const wp = buildWatchPlan(c, args);
    const command = await DotnetService.dotnetPath();
    return { command, args: wp.args, env: { ...wp.env, ...env }, cwd: c.cwd?.trim() || dirname(c.projectPath), commandLine: formatCommandLine({ command: 'dotnet', args: wp.args }), projectPath: modelFor(c.projectPath)?.path ?? c.projectPath, prebuild: false };
  }
  const prebuild = c.buildBeforeRun ?? getSetting<boolean>('run.buildBeforeRun');
  const cmd = dotnetCommands.run(c.projectPath, DotnetService.flags(), {
    configuration: c.configuration || 'Debug',
    framework: c.framework || undefined,
    launchProfile: c.launchProfile || undefined,
    noLaunchProfile: !c.launchProfile && c.noLaunchProfile,
    noBuild: prebuild,
    args,
    env,
  });
  const command = await DotnetService.dotnetPath();
  const model = modelFor(c.projectPath);
  return { command, args: cmd.args, env: { ...cmd.env, ...env }, cwd: c.cwd?.trim() || dirname(c.projectPath), commandLine: formatCommandLine({ command: 'dotnet', args: cmd.args }), projectPath: model?.path ?? c.projectPath, prebuild };
}

export const RunService = {
  sessionsOf(configId: string): RunSessionMeta[] {
    return useRuns.getState().sessions.filter((s) => s.configId === configId);
  },

  async run(config?: RunConfig, opts: { hotReload?: boolean } = {}): Promise<string | null> {
    const c = config ?? selectedConfig();
    if (!c) {
      notify({ kind: 'warning', title: 'Nothing to run', message: 'No run configuration is available. Open a solution with a runnable project.', timeoutMs: 3000 });
      return null;
    }
    if (c.disabledReason) {
      notify({ kind: 'warning', title: c.name, message: c.disabledReason, timeoutMs: 4000 });
      return null;
    }
    if (c.type === 'compound') {
      for (const id of c.children ?? []) {
        const child = configById(id);
        if (child && child.id !== c.id) await RunService.run(child);
      }
      return null;
    }
    if (c.type === 'dotnet-tests') {
      void import('../tests/runConfig').then((m) => m.runTestConfig(c, false));
      return null;
    }
    const hot = !!(opts.hotReload ?? c.hotReload) && (c.type === 'dotnet-project' || c.type === 'launch-profile') && !!c.projectPath && !c.exePath;
    const hrMod = hot ? await import('../hotreload/service') : null;
    if (hrMod) {
      const why = hrMod.unavailableReason();
      if (why) {
        notify({ kind: 'warning', title: 'Hot Reload unavailable', message: why, timeoutMs: 6000 });
        return null;
      }
    }
    let plan: RunPlan;
    try {
      plan = await planRun(c, hot);
    } catch (err) {
      notify({ kind: 'error', title: 'Cannot run', message: err instanceof Error ? err.message : String(err) });
      return null;
    }
    const id = uid('run');
    const ring = new LineRing(getSetting<number>('run.consoleBufferLines'));
    rings.set(id, ring);
    // Replace a finished, unpinned tab of the same config (like Rider) so tabs do not pile up.
    const stale = useRuns.getState().sessions.filter((s) => s.configId === c.id && !isActiveStatus(s.status) && !s.pinned);
    for (const s of stale) RunService.close(s.id);
    const meta: RunSessionMeta = { id, configId: c.id, title: c.name, status: plan.prebuild ? 'building' : 'running', startedAt: Date.now(), commandLine: plan.commandLine, version: 0, pinned: false, hotReload: hot || undefined };
    useRuns.setState((s) => ({ sessions: [...s.sessions, meta], activeId: id }));
    const reveal = c.openRunWindow !== false;
    if (reveal) useLayout.getState().showToolWindow('run');
    useRunConfigs.getState().select(c.id);
    tapRunStart(id, c.name);

    if (plan.prebuild && plan.projectPath) {
      ring.push(`Building ${c.name} (see the Build window)…`);
      patch(id, { version: 1 });
      const r = await BuildService.run({ kind: 'build', scope: 'project', target: plan.projectPath, title: `Build ${c.name}`, configuration: c.configuration || 'Debug', framework: c.framework || undefined });
      if (!r.ok) {
        ring.push(r.cancelled ? 'Build cancelled.' : `Build failed with ${r.summary.errorCount} error(s) — the application was not started.`);
        patch(id, { status: 'failed', endedAt: Date.now(), exitCode: r.cancelled ? null : 1, version: 2 });
        useRunConfigs.getState().recordRun(c.id, { at: Date.now(), exitCode: 1, status: 'build-failed' });
        if (!r.cancelled) useLayout.getState().showToolWindow('build');
        return id;
      }
      // The tab was closed during the build: starting now would leave a process with no UI to stop it.
      if (!rings.has(id)) return id;
      ring.dropped = 0;
      patch(id, { status: 'running' });
    }

    const bump = throttle(() => patch(id, { version: (useRuns.getState().sessions.find((s) => s.id === id)?.version ?? 0) + 1 }), 100);
    const handle = startTask({
      command: plan.command,
      args: plan.args,
      cwd: plan.cwd,
      env: plan.env,
      label: `Run ${c.name}`,
      kind: 'run',
      maxLines: getSetting<number>('run.consoleBufferLines'),
      onLine: (line) => {
        ring.push(line);
        tapRunLine(id, line);
        if (hrMod) hrMod.HotReload.onLine(id, line);
        const cur = useRuns.getState().sessions.find((s) => s.id === id);
        if (cur && !cur.url && line.includes('http')) {
          const url = detectServerUrl(line);
          if (url) {
            patch(id, { url });
            if (getSetting<boolean>('run.openBrowser')) void platform().system.openExternal(url);
          }
        }
        bump();
      },
    });
    tasks.set(id, handle);
    if (hrMod) {
      const hr = readWatchOptions();
      hrMod.HotReload.begin({ runId: id, configId: c.id, projectDir: dirname(plan.projectPath ?? c.projectPath ?? ''), autoRestart: hr.rudeEdit === 'restart', hotReload: !hr.restartOnly, write: (d) => handle.write(d) });
    }
    const poll = setInterval(() => {
      const pid = handle.pid();
      if (pid !== undefined) {
        patch(id, { pid });
        clearInterval(poll);
      }
    }, 150);
    void handle.done.then((r) => {
      clearInterval(poll);
      tasks.delete(id);
      tapRunEnd(id);
      hrMod?.HotReload.end(id, r.code);
      const stopped = r.cancelled;
      const status: RunStatus = stopped ? 'stopped' : r.code === 0 ? 'finished' : 'failed';
      patch(id, { status, endedAt: Date.now(), exitCode: stopped ? r.code : r.code, version: (useRuns.getState().sessions.find((s) => s.id === id)?.version ?? 0) + 1 });
      // With the Run window kept closed a crash would otherwise go unnoticed.
      if (!reveal && status === 'failed') {
        notify({
          kind: 'error',
          title: `${c.name} exited with code ${r.code}`,
          timeoutMs: 8000,
          actions: [{ label: 'Show output', run: () => { RunService.setActive(id); useLayout.getState().showToolWindow('run'); } }],
        });
      }
      useRunConfigs.getState().recordRun(c.id, { at: Date.now(), exitCode: r.code, status });
    });
    return id;
  },

  async stop(id: string): Promise<void> {
    await tasks.get(id)?.cancel();
  },

  async stopAll(): Promise<void> {
    await Promise.all([...tasks.values()].map((t) => t.cancel()));
    if (BuildService.isRunning) await BuildService.stop();
  },

  async rerun(id?: string): Promise<void> {
    const sid = id ?? useRuns.getState().activeId;
    const s = useRuns.getState().sessions.find((x) => x.id === sid);
    const cfg = s ? configById(s.configId) : selectedConfig();
    if (s && isActiveStatus(s.status)) {
      const t = tasks.get(s.id);
      await t?.cancel();
      await t?.done;
    }
    await RunService.run(cfg, { hotReload: s?.hotReload });
  },

  close(id: string): void {
    void tasks.get(id)?.cancel();
    rings.delete(id);
    useRuns.setState((s) => {
      const sessions = s.sessions.filter((x) => x.id !== id);
      return { sessions, activeId: s.activeId === id ? sessions[sessions.length - 1]?.id : s.activeId };
    });
  },

  clear(id: string): void {
    getRunRing(id).clear();
    patch(id, { version: (useRuns.getState().sessions.find((s) => s.id === id)?.version ?? 0) + 1 });
  },

  setActive(id: string): void {
    useRuns.setState({ activeId: id });
  },

  togglePin(id: string): void {
    const s = useRuns.getState().sessions.find((x) => x.id === id);
    if (s) patch(id, { pinned: !s.pinned });
  },

  /** Config shown in the toolbar widget (selected, else default). */
  current: selectedConfig,
  all: allConfigs,
};

export interface CustomRunOptions {
  /** Stable key: a finished, unpinned tab with the same key is replaced by the next run. */
  key: string;
  title: string;
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  commandLine: string;
  onLine?(line: string): void;
  onEnd?(r: { code: number | null; cancelled: boolean; error?: string }): void;
}

/** A Run-window session for an arbitrary process (external tools, runnable scratch files). Same ring buffer / cancel / tree-kill as normal runs. */
export function startCustomRun(o: CustomRunOptions): string {
  const id = uid('run');
  const ring = new LineRing(getSetting<number>('run.consoleBufferLines'));
  rings.set(id, ring);
  for (const s of useRuns.getState().sessions.filter((x) => x.configId === o.key && !isActiveStatus(x.status) && !x.pinned)) RunService.close(s.id);
  const meta: RunSessionMeta = { id, configId: o.key, title: o.title, status: 'running', startedAt: Date.now(), commandLine: o.commandLine, version: 0, pinned: false };
  useRuns.setState((s) => ({ sessions: [...s.sessions, meta], activeId: id }));
  useLayout.getState().showToolWindow('run');
  const bump = throttle(() => patch(id, { version: (useRuns.getState().sessions.find((s) => s.id === id)?.version ?? 0) + 1 }), 100);
  const handle = startTask({ command: o.command, args: o.args, cwd: o.cwd, env: o.env, label: o.title, kind: 'run', maxLines: getSetting<number>('run.consoleBufferLines'), onLine: (line) => { ring.push(line); o.onLine?.(line); bump(); } });
  tasks.set(id, handle);
  const poll = setInterval(() => { const pid = handle.pid(); if (pid !== undefined) { patch(id, { pid }); clearInterval(poll); } }, 150);
  void handle.done.then((r) => {
    clearInterval(poll);
    tasks.delete(id);
    patch(id, { status: r.cancelled ? 'stopped' : r.code === 0 ? 'finished' : 'failed', endedAt: Date.now(), exitCode: r.code, version: (useRuns.getState().sessions.find((s) => s.id === id)?.version ?? 0) + 1 });
    o.onEnd?.({ code: r.code, cancelled: r.cancelled, error: (r as { error?: string }).error });
  });
  return id;
}
