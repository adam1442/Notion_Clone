import { registerAction } from '@/actions/registry';
import { registerExplorerMenuContributor } from '@/features/explorer/menus';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { menuSeparator } from '@/ui/menuStore';
import { EF_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.ef` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Entity Framework Core tools (agent 29). The window, service and dialogs are lazy; nothing runs until the window opens. */
  registerSettings(EF_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Entity Framework'], title: 'Entity Framework', keywords: ['ef', 'efcore', 'migrations', 'dotnet-ef', 'dbcontext', 'database update', 'scaffold'] });
  toolWindows.register({ id: 'entityFramework', category: 'Tools', defaultVisible: false, description: 'Entity Framework migrations and DbContexts.', title: 'Entity Framework', icon: 'database', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 320, component: () => import('./EfPanel') });

  const MENU = ['Tools', 'Entity Framework'];
  const svc = (): Promise<typeof import('./service')> => import('./service');
  const dlg = (): Promise<typeof import('./dialogs')> => import('./dialogs');
  const open = (): void => { useLayout.getState().showToolWindow('entityFramework'); };
  /** Opens the window and makes sure project/tool state is initialised before running `fn`. */
  const withEf = (fn: (s: typeof import('./service'), d: typeof import('./dialogs')) => Promise<void> | void) => async (): Promise<void> => { open(); const [s, d] = await Promise.all([svc(), dlg()]); await s.initEf(); await fn(s, d); };

  registerAction({ id: 'ef.open', title: 'Entity Framework', category: 'View', icon: 'database', keys: { rider: ['Ctrl+Alt+Shift+E'], vs: ['Ctrl+Alt+Shift+E'], vscode: ['Ctrl+Alt+Shift+E'] }, aliases: ['ef core', 'migrations', 'dbcontext'], menu: { path: MENU, order: 1, group: 'window' }, run: open });
  registerAction({ id: 'ef.addMigration', title: 'Entity Framework: Add Migration…', category: 'Tools', aliases: ['dotnet ef migrations add'], menu: { path: MENU, order: 2, group: 'migrations' }, run: withEf((_s, d) => d.showAddMigrationDialog()) });
  registerAction({ id: 'ef.removeMigration', title: 'Entity Framework: Remove Last Migration', category: 'Tools', aliases: ['dotnet ef migrations remove'], menu: { path: MENU, order: 3, group: 'migrations' }, run: withEf(async (s) => { await s.refreshMigrations(); await s.removeLastMigration(); }) });
  registerAction({ id: 'ef.updateDatabase', title: 'Entity Framework: Update Database…', category: 'Tools', aliases: ['dotnet ef database update'], menu: { path: MENU, order: 4, group: 'database' }, run: withEf(async (s, d) => { await s.refreshMigrations(); await d.showUpdateDialog(); }) });
  registerAction({ id: 'ef.script', title: 'Entity Framework: Generate SQL Script…', category: 'Tools', aliases: ['dotnet ef migrations script', 'idempotent'], menu: { path: MENU, order: 5, group: 'database' }, run: withEf(async (s, d) => { await s.refreshMigrations(); await d.showScriptDialog(); }) });
  registerAction({ id: 'ef.dropDatabase', title: 'Entity Framework: Drop Database…', category: 'Tools', aliases: ['dotnet ef database drop'], menu: { path: MENU, order: 6, group: 'database' }, run: withEf((s) => s.dropDatabase()) });
  registerAction({ id: 'ef.scaffold', title: 'Entity Framework: Scaffold DbContext from Database…', category: 'Tools', aliases: ['reverse engineer', 'dotnet ef dbcontext scaffold'], menu: { path: MENU, order: 7, group: 'scaffold' }, run: withEf((_s, d) => d.showScaffoldDialog()) });
  registerAction({ id: 'ef.refresh', title: 'Entity Framework: Refresh Migrations', category: 'Tools', menu: { path: MENU, order: 8, group: 'scaffold' }, run: withEf((s) => s.refreshMigrations()) });
  registerAction({ id: 'ef.installTool', title: 'Entity Framework: Install / Update dotnet-ef Tool', category: 'Tools', aliases: ['dotnet tool install dotnet-ef'], menu: { path: MENU, order: 20, group: 'tool' }, run: withEf(async (s) => { await s.installTool('portable', !!s.useEf.getState().tool?.available); }) });
  registerAction({
    id: 'ef.selfChecks', title: 'Entity Framework: Run Parser Self-Checks', category: 'Settings', aliases: ['ef parser self test'],
    run: async () => { const r = (await import('./commands')).runEfSelfChecks(); notify({ kind: r.failed.length ? 'error' : 'success', title: `EF self-checks: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 5).join('\n') || undefined }); },
  });

  registerExplorerMenuContributor('ef', (nodes) => {
    const n = nodes.length === 1 ? nodes[0] : undefined;
    if (!n || n.kind !== 'project' || !n.path) return [];
    const path = n.path;
    return [menuSeparator('ef:sep'), { id: 'ef:open', label: 'Entity Framework…', run: () => void import('./service').then(async (s) => { open(); await s.initEf(); await s.setProject(path); }) }];
  });
}
