import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { PERFORMANCE_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.performance` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Live Performance Monitor (agent 29). Lazy window; the sampler exists only while the window is mounted. */
  registerSettings(PERFORMANCE_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Performance Monitor'], title: 'Performance Monitor', keywords: ['cpu', 'memory', 'working set', 'dotnet-counters', 'gc', 'leak', 'profiler'] });
  toolWindows.register({ id: 'performance', category: 'Tools', defaultVisible: false, description: 'Live CPU and memory of the running app.', title: 'Performance', icon: 'history', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 360, component: () => import('./PerfPanel') });

  const MENU = ['Tools', 'Performance Monitor'];
  registerAction({ id: 'performance.open', title: 'Performance Monitor', category: 'View', icon: 'history', keys: { rider: ['Ctrl+Alt+Shift+M'], vs: ['Ctrl+Alt+Shift+M'], vscode: ['Ctrl+Alt+Shift+M'] }, aliases: ['cpu', 'memory', 'working set', 'gc', 'dotnet-counters', 'live performance'], menu: { path: MENU, order: 1, group: 'window' }, run: () => useLayout.getState().showToolWindow('performance') });
  registerAction({ id: 'performance.copyCsv', title: 'Performance Monitor: Copy History as CSV', category: 'Tools', menu: { path: MENU, order: 2, group: 'data' }, run: async () => { const [s, c] = await Promise.all([import('./sampler'), import('@/ui/clipboard')]); await c.writeClipboard(s.csv()); notify({ kind: 'success', title: 'CSV copied', timeoutMs: 2000 }); } });
  registerAction({ id: 'performance.togglePause', title: 'Performance Monitor: Pause / Resume Sampling', category: 'Tools', menu: { path: MENU, order: 3, group: 'data' }, run: async () => { const s = await import('./sampler'); s.setPaused(s.usePerf.getState().status === 'sampling'); } });
  registerAction({
    id: 'performance.selfChecks', title: 'Performance Monitor: Run Counter Parser Self-Checks', category: 'Settings', aliases: ['dotnet-counters parser self test'],
    run: async () => { const r = (await import('./counterParse')).runCounterSelfChecks(); notify({ kind: r.failed.length ? 'error' : 'success', title: `Counter self-checks: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 5).join('\n') || undefined }); },
  });
}
