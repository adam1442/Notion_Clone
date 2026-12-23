import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { notify } from '@/state/notifications.store';
import { selectedConfig } from '../run/configStore';
import { HOT_RELOAD_DEFINITIONS } from './settings';
import { HotReloadWidget } from './widget';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.hotreload` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Hot Reload via `dotnet watch` (agent 24). Heavy modules (service, store parsing) load on first use. */
  registerSettings(HOT_RELOAD_DEFINITIONS);
  registerSettingsPage({ path: ['Build, Execution, Deployment', 'Hot Reload'], title: 'Hot Reload', keywords: ['dotnet watch', 'hot reload', 'rude edit', 'xaml', 'restart', 'live'] });
  statusBarWidgets.register({ id: 'hotReload', title: 'Hot Reload', align: 'right', priority: 56, component: HotReloadWidget });

  const unavailable = async (): Promise<string | null> => (await import('./service')).unavailableReason();

  registerAction({
    id: 'run.hotReload', title: 'Run with Hot Reload (dotnet watch)', category: 'Run', icon: 'run', aliases: ['dotnet watch', 'hot reload', 'live reload'],
    keys: { rider: ['Ctrl+Alt+Shift+F10'], vs: ['Ctrl+Alt+Shift+F10'], vscode: ['Ctrl+Alt+Shift+F10'] },
    menu: { path: ['Run'], order: 15, group: 'hotreload' },
    enabled: () => true,
    run: async () => {
      const why = await unavailable();
      if (why) return void notify({ kind: 'warning', title: 'Hot Reload unavailable', message: why, timeoutMs: 6000 });
      const { RunService } = await import('../run/runService');
      await RunService.run(selectedConfig(), { hotReload: true });
    },
  });

  registerAction({
    id: 'hotReload.apply', title: 'Apply Hot Reload Changes', category: 'Run', icon: 'refresh', aliases: ['save all for hot reload', 'apply code changes'],
    keys: { rider: ['Ctrl+Alt+Shift+F9'], vs: ['Ctrl+Alt+Shift+F9'], vscode: ['Ctrl+Alt+Shift+F9'] },
    menu: { path: ['Run'], order: 16, group: 'hotreload' },
    run: async () => {
      const m = await import('./service');
      if (m.HotReload.live().length === 0) return void notify({ kind: 'info', title: 'No Hot Reload session is running', message: 'Start one with Run ▸ Run with Hot Reload.', timeoutMs: 3500 });
      await m.HotReload.apply();
    },
  });

  registerAction({
    id: 'hotReload.restart', title: 'Hot Reload: Restart (Rebuild)', category: 'Run', aliases: ['rebuild and restart', 'rude edit'],
    run: async () => {
      const m = await import('./service');
      const s = m.HotReload.live()[0];
      if (!s) return void notify({ kind: 'info', title: 'No Hot Reload session is running', timeoutMs: 3000 });
      if (s.prompt) await m.HotReload.answer(s.runId, true);
      else await m.HotReload.restart(s.runId);
    },
  });

  registerAction({
    id: 'hotReload.runSelfChecks', title: 'Hot Reload: Run Pattern Self-Checks', category: 'Settings', aliases: ['dotnet watch patterns self test'],
    run: async () => {
      const r = (await import('./selfChecks')).runHotReloadSelfChecks();
      notify({ kind: r.failed.length ? 'error' : 'success', title: `Hot Reload self-checks: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 5).join('\n') || undefined });
    },
  });
}
