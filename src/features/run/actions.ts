import { registerAction } from '@/actions/registry';
import { useDebug } from '@/features/debug/state';
import { platform } from '@/app/services';
import { readText, writeText } from '@/platform/fsUtils';
import { dirname, join, normalize, normalizeKey } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { simState } from '@/platform/web/simRegistry';
import { BuildService } from '../build/buildService';
import { reloadProject } from '../project/projectStore';
import { allConfigs, selectedConfig, type RunConfig } from './configStore';
import { useConfigDialog } from './EditConfigsDialog';
import { RunService, useRuns } from './runService';

interface ProjectArgs { projectPath?: string; path?: string; id?: string }
const args = (a: unknown): ProjectArgs => (a && typeof a === 'object' ? (a as ProjectArgs) : {});

/** Run/Build actions (ids documented in docs/RUN_BUILD.md). Shortcuts are Rider defaults; agent 7 owns scheme switching. */
export function registerRunActions(): void {
  registerAction({ id: 'run.run', title: 'Run', category: 'Run', icon: 'run', defaultKeys: ['Shift+F10'], run: () => void RunService.run() });
  registerAction({ id: 'run.stop', title: 'Stop', category: 'Run', icon: 'stop', defaultKeys: ['Ctrl+F2'], run: async () => {
    const debug = await import('@/features/debug/session');
    const debugState = await import('@/features/debug/state');
    if (debugState.useDebug.getState().status !== 'idle') return debug.DebugSession.stop(true);
    const s = useRuns.getState();
    const cfg = selectedConfig();
    const live = s.sessions.filter((x) => (x.status === 'running' || x.status === 'building') && (!cfg || x.configId === cfg.id));
    if (BuildService.isRunning && live.length === 0) return BuildService.stop();
    const target = live[live.length - 1] ?? s.sessions.filter((x) => x.status === 'running').pop();
    if (target) await RunService.stop(target.id);
  } });
  registerAction({ id: 'run.rerun', title: 'Rerun', category: 'Run', defaultKeys: ['Ctrl+F5'], run: () => RunService.rerun() });
  registerAction({ id: 'run.stopAll', title: 'Stop All', category: 'Run', run: () => RunService.stopAll() });
  registerAction({ id: 'run.editConfigurations', title: 'Edit Configurations…', category: 'Run', run: () => useConfigDialog.getState().show(selectedConfig()?.id) });
  registerAction({
    id: 'run.project', title: 'Run Project', category: 'Run',
    run: async (ctx) => {
      const p = args(ctx.args).projectPath;
      if (!p) return void RunService.run();
      const k = normalizeKey(p);
      const cfgs = allConfigs().filter((c) => c.projectPath && normalizeKey(c.projectPath) === k && !c.disabledReason);
      const cfg: RunConfig | undefined = cfgs.find((c) => c.type === 'launch-profile') ?? cfgs[0] ?? { id: `adhoc:${k}`, name: p.slice(p.lastIndexOf('/') + 1).replace(/\.[^.]+$/, ''), type: 'dotnet-project', projectPath: p, configuration: 'Debug', noLaunchProfile: true };
      await RunService.run(cfg);
    },
  });

  const build = (id: string, title: string, run: (p?: string) => Promise<unknown>, keys?: string[]): void => {
    registerAction({ id, title, category: 'Build', defaultKeys: keys, icon: 'build', run: async (ctx) => void (await run(args(ctx.args).projectPath)) });
  };
  build('build.solution', 'Build Solution', () => BuildService.buildSolution('build'), ['Ctrl+F9']);
  build('build.rebuildSolution', 'Rebuild Solution', () => BuildService.buildSolution('rebuild'));
  build('build.cleanSolution', 'Clean Solution', () => BuildService.buildSolution('clean'));
  build('build.project', 'Build Project', (p) => BuildService.buildProject('build', p), ['Ctrl+Shift+F9']);
  build('build.rebuildProject', 'Rebuild Project', (p) => BuildService.buildProject('rebuild', p));
  build('build.cleanProject', 'Clean Project', (p) => BuildService.buildProject('clean', p));
  registerAction({ id: 'build.stop', title: 'Stop Build', category: 'Build', run: () => BuildService.stop() });
  registerAction({ id: 'build.nextError', title: 'Next Build Error', category: 'Build', defaultKeys: ['F8'], when: '!debugPaused', enabled: () => useDebug.getState().status !== 'paused', run: () => BuildService.navigate(1) });
  registerAction({ id: 'build.prevError', title: 'Previous Build Error', category: 'Build', defaultKeys: ['Shift+F8'], when: '!debugPaused', enabled: () => useDebug.getState().status !== 'paused', run: () => BuildService.navigate(-1) });
  registerAction({
    id: 'build.demo.toggleError', title: 'Browser Demo: Toggle Simulated Build Error', category: 'Build',
    run: () => {
      simState.forceBuildError = !simState.forceBuildError;
      notify({ kind: 'info', title: `Simulated build error ${simState.forceBuildError ? 'ON' : 'OFF'}`, message: 'Applies to the simulated compiler of the browser preview only.', timeoutMs: 2500 });
    },
  });

  registerAction({
    id: 'project.removeReference', title: 'Remove Project Reference', category: 'Project',
    run: async (ctx) => {
      const a = args(ctx.args);
      const proj = a.projectPath;
      const target = a.path ?? a.id;
      if (!proj || !target) return;
      const fs = platform().fs;
      const text = await readText(fs, proj);
      const dir = dirname(proj);
      const re = /^[ \t]*<ProjectReference\b[^>]*\bInclude\s*=\s*"([^"]+)"[^>]*?(?:\/>|>[\s\S]*?<\/ProjectReference>)[ \t]*\r?\n?/gim;
      let removed = false;
      const next = text.replace(re, (m, inc: string) => {
        const abs = normalize(join(dir, inc.replace(/\\/g, '/')));
        if (normalizeKey(abs) === normalizeKey(target) || normalizeKey(inc.replace(/\\/g, '/')) === normalizeKey(target)) {
          removed = true;
          return '';
        }
        return m;
      });
      if (!removed) return void notify({ kind: 'warning', title: 'Reference not found in project file', timeoutMs: 3000 });
      await writeText(fs, proj, next.replace(/^[ \t]*<ItemGroup>\s*<\/ItemGroup>[ \t]*\r?\n?/gim, ''));
      await reloadProject(proj).catch(() => undefined);
      notify({ kind: 'success', title: 'Project reference removed', timeoutMs: 2000 });
    },
  });
}
