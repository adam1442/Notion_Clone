import { registerAction } from '@/actions/registry';
import { registerSettings } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';
import { toolWindows } from '@/shell/toolWindows';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.dependencies` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  const PAGE = ['Build, Execution, Deployment', 'Dependencies'];
  const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, description, category: PAGE, scope: 'app', group, ...extra });

  /** Dependency graph & package health (agent 28). Startup cost: setting definitions, one descriptor, a few actions. Nothing polls. */
  registerSettings([
    d('dependencies.timeoutSec', 'number', 300, 'Package check timeout (seconds)', 'Outdated / vulnerable / deprecated checks run “dotnet list package” in the background and are killed (process tree) after this time.', 'Checks', { min: 30, max: 1800, step: 30 }),
    d('dependencies.includeTransitiveOutdated', 'boolean', false, 'Include transitive packages in “Check outdated”', 'Slower; vulnerable checks always include transitive packages.', 'Checks'),
  ]);

  toolWindows.register({ id: 'dependencies', category: 'Project', defaultVisible: false, description: 'Project dependency graph and package health.', title: 'Dependencies', icon: 'structure', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 380, component: () => import('./DependenciesPanel') });

  const show = async (): Promise<void> => { (await import('@/state/layout.store')).useLayout.getState().showToolWindow('dependencies'); };

  registerAction({
    id: 'dependencies.show',
    title: 'Show Dependencies (Project Graph & Package Health)',
    category: 'View',
    aliases: ['project graph', 'project references', 'cycles', 'vulnerable packages', 'outdated packages', 'nuget health'],
    keys: { rider: ['Ctrl+Alt+Shift+D'], vs: ['Ctrl+Alt+Shift+D'], vscode: ['Ctrl+Alt+Shift+D'] },
    menu: { path: ['View', 'Tool Windows'], order: 61, group: 'assets' },
    run: show,
  });

  for (const [id, title, kind] of [['dependencies.checkVulnerable', 'Check Vulnerable Packages', 'vulnerable'], ['dependencies.checkOutdated', 'Check Outdated Packages', 'outdated'], ['dependencies.checkDeprecated', 'Check Deprecated Packages', 'deprecated']] as const) {
    registerAction({
      id, title, category: 'Build', aliases: ['dotnet list package', 'nuget audit'],
      menu: { path: ['Tools'], order: 85, group: 'dependencies' },
      run: async () => {
        await show();
        const [{ useProjects }, { runCheck }, { getSetting }] = await Promise.all([import('@/features/project/projectStore'), import('./checks'), import('@/features/settings/api')]);
        const s = useProjects.getState();
        const target = s.solution?.path ?? s.descriptor?.entryPath ?? s.refs[0]?.path;
        if (target) await runCheck(kind, target, target, kind === 'outdated' && getSetting<boolean>('dependencies.includeTransitiveOutdated'));
      },
    });
  }

  registerAction({
    id: 'dependencies.cancelCheck',
    title: 'Cancel Package Check',
    category: 'Build',
    run: async () => { (await import('./checks')).cancelCheck(); },
  });
}
