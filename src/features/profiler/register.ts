import { registerAction } from '@/actions/registry';
import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { registerGuideActions, registerProfilerActions } from './ide/actions';
import { registerIdeIntegration } from './ide/overlayRegister';
import { ProfilerLensChip, ProfilerStatusWidget } from './ide/StatusWidget';
import { PROFILER_DEFINITIONS } from './settings';
import { STRINGS } from './strings';

/**
 * Registers this feature (built-in plugin `kekenik.profiler`, inside a registration scope).
 * Nothing heavy is imported here: the panel and the host client load when the window opens.
 */
export function register(): void {
  registerSettings(PROFILER_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Profiler'], title: 'Profiler', load: () => import('./views/ProfilerSettingsPage'), keywords: ['profiler', 'performance', 'memory', 'cpu', 'slow', 'freeze', 'leak', 'trace'] });
  toolWindows.register({ id: 'profiler', category: 'Tools', defaultVisible: false, description: 'Find why your .NET app is slow or uses too much memory.', title: STRINGS.title, icon: 'history', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 360, component: () => import('./views/ProfilerPanel') });
  registerAction({ id: 'profiler.open', title: STRINGS.title, category: 'View', icon: 'history', keys: { rider: ['Ctrl+Alt+Shift+O'], vs: ['Ctrl+Alt+Shift+O'], vscode: ['Ctrl+Alt+Shift+O'] }, aliases: ['profile', 'slow app', 'memory leak', 'freeze', 'trace', 'diagnostics'], menu: { path: ['Tools', 'Profiler'], order: 1, group: 'window' }, run: () => useLayout.getState().showToolWindow('profiler') });
  registerProfilerActions();
  registerGuideActions();
  registerIdeIntegration();
  statusBarWidgets.register({ id: 'profiler', title: 'Profiler', align: 'left', priority: 40, component: ProfilerStatusWidget });
  statusBarWidgets.register({ id: 'profiler-lens', title: 'Profiler lens', align: 'left', priority: 41, component: ProfilerLensChip });
  // Disabling the plugin must not leave a host process behind.
  track(toDisposable(() => { void import('./host/client').then((m) => m.profilerHost.stop('plugin-disabled')); }));
}
