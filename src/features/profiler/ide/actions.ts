import { registerAction } from '@/actions/registry';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import type { PresetId } from '../model/presets';

/**
 * Profiler actions (menu Run + Tools ▸ Profiler, Run-widget split button, Explorer context menu).
 * Each `run` imports the heavy code only when invoked, so nothing of the profiler loads at startup.
 */
const MENU = ['Tools', 'Profiler'];
interface Args { projectPath?: string }
const argsOf = (a: unknown): Args => (a && typeof a === 'object' ? (a as Args) : {});

async function profileProject(projectPath: string | undefined, preset?: PresetId): Promise<void> {
  const cfgMod = await import('@/features/run/configStore');
  const path = projectPath ?? cfgMod.selectedConfig()?.projectPath;
  if (!path) {
    notify({ kind: 'warning', title: 'Nothing to profile', message: 'Open a .NET project, or attach to a running app (Run ▸ Attach Profiler to Running App).', timeoutMs: 5000 });
    useLayout.getState().showToolWindow('profiler');
    return;
  }
  const svc = await import('../session/service');
  await svc.profileTarget({ kind: 'project', projectPath: path, name: basename(path, '.csproj') }, preset);
}

export function registerProfilerActions(): void {
  const run = { path: ['Run'], group: 'profile' };
  registerAction({
    id: 'profiler.profileProject', title: 'Profile Project', category: 'Run', icon: 'history', aliases: ['profile', 'profiler', 'find slow code'],
    keys: { rider: ['Alt+F5'], vs: ['Alt+F5'], vscode: ['Alt+F5'] }, menu: { ...run, order: 40 },
    run: (ctx) => profileProject(argsOf(ctx.args).projectPath),
  });
  registerAction({ id: 'profiler.profileCpu', title: 'Profile with CPU', category: 'Run', menu: { path: MENU, order: 10, group: 'record' }, run: (ctx) => profileProject(argsOf(ctx.args).projectPath, 'cpu') });
  registerAction({ id: 'profiler.profileMemory', title: 'Profile with Memory', category: 'Run', menu: { path: MENU, order: 11, group: 'record' }, run: (ctx) => profileProject(argsOf(ctx.args).projectPath, 'memory') });
  registerAction({ id: 'profiler.profileStartup', title: 'Profile Startup', category: 'Run', menu: { path: MENU, order: 12, group: 'record' }, run: (ctx) => profileProject(argsOf(ctx.args).projectPath, 'startup') });
  registerAction({
    id: 'profiler.attach', title: 'Attach Profiler to Running App…', category: 'Run', aliases: ['profile running process'], menu: { ...run, order: 41 },
    run: async () => {
      useLayout.getState().showToolWindow('profiler');
      const ui = await import('../store/uiStore');
      const { useRuns, isActiveStatus } = await import('@/features/run/runService');
      const running = useRuns.getState().sessions.filter((s) => s.pid && s.status === 'running' && isActiveStatus(s.status)).pop();
      if (running?.pid) ui.useProfilerUi.getState().setTarget(`pid:${running.pid}`);
      else notify({ kind: 'info', title: 'No running app found', message: 'Start your app first, or choose “Process ID…” in the Profiler’s target list.', timeoutMs: 6000 });
    },
  });
  registerAction({ id: 'profiler.stop', title: 'Stop Recording', category: 'Run', menu: { path: MENU, order: 20, group: 'control' }, run: async () => { const s = await import('../session/service'); await s.recorder.stop(); } });
  registerAction({
    id: 'profiler.snapshot', title: 'Take Heap Snapshot', category: 'Run', aliases: ['memory snapshot', 'dump'], menu: { path: MENU, order: 21, group: 'control' },
    run: async () => {
      const s = await import('../session/service');
      const pid = s.currentPid();
      if (!pid) { useLayout.getState().showToolWindow('profiler'); notify({ kind: 'info', title: 'Choose a running app', message: 'Open the Live page and pick the app, then take the snapshot.', timeoutMs: 5000 }); return; }
      await s.snapshotOf(pid);
    },
  });
  registerAction({ id: 'profiler.markMoment', title: 'Mark Moment', category: 'Run', menu: { path: MENU, order: 22, group: 'control' }, run: async () => { const s = await import('../session/service'); s.markMoment(); } });
}

/** Learning and first-run entries (Tools ▸ Profiler and Help). */
export function registerGuideActions(): void {
  registerAction({ id: 'profiler.playground', title: 'Create Profiler Playground…', category: 'Run', aliases: ['profiler sample', 'demo app'], menu: { path: MENU, order: 30, group: 'learn' }, run: async () => { const m = await import('../playground/create'); await m.createPlaygroundInteractive(); } });
  registerAction({
    id: 'profiler.tour', title: 'Profiler Tour', category: 'Help', aliases: ['profiler guide', 'onboarding'], menu: { path: ['Help'], order: 60, group: 'profiler' },
    run: async () => { useLayout.getState().showToolWindow('profiler'); (await import('../onboarding/tourStore')).useTour.getState().start(); },
  });
  registerAction({
    id: 'profiler.learn', title: 'Learn Profiling', category: 'Help', aliases: ['profiler help', 'flame graph', 'memory leak help'], menu: { path: MENU, order: 31, group: 'learn' },
    run: async () => { useLayout.getState().showToolWindow('profiler'); (await import('../learn/learnStore')).useLearn.getState().show(); },
  });
}
