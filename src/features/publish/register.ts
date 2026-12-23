import { registerAction } from '@/actions/registry';
import { registerSettings } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { notify } from '@/state/notifications.store';
import { PUBLISH_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.publish` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /**
   * Publish Wizard (agent 23). Startup cost: setting definitions, a tool-window descriptor and three action descriptors.
   * The wizard, the runner and the panel are imported when first used.
   */
  registerSettings(PUBLISH_DEFINITIONS);

  toolWindows.register({
    id: 'publish', category: 'Project', defaultVisible: false, description: 'Publish profiles and deployment.',
    title: 'Publish',
    icon: 'upload',
    anchor: 'bottom',
    stripeGroup: 'bottom',
    defaultSize: 360,
    component: () => import('./PublishPanel'),
  });

  interface Args { projectPath?: string }
  const argsOf = (x: unknown): Args => (x && typeof x === 'object' ? (x as Args) : {});

  async function resolveProject(explicit?: string): Promise<string | undefined> {
    if (explicit) return explicit;
    const [{ useExplorer }, { explorerTree }, { useProjects }, { EditorService }, { projectService }] = await Promise.all([
      import('@/features/explorer/explorerStore'), import('@/features/explorer/tree'), import('@/features/project/projectStore'), import('@/features/editor/service/EditorService'), import('@/features/project/projectService'),
    ]);
    for (const id of useExplorer.getState().selected) {
      const n = explorerTree.get(id);
      const p = n?.kind === 'project' ? n.path : n?.projectPath;
      if (p) return p;
    }
    const s = useProjects.getState();
    const active = EditorService.activePath;
    return s.startupProject ?? (active ? projectService.getProjectForFile(active)?.path : undefined) ?? s.refs[0]?.path;
  }

  registerAction({
    id: 'project.publish',
    title: 'Publish…',
    category: 'Build',
    icon: 'upload',
    aliases: ['dotnet publish', 'pubxml', 'single file', 'self-contained', 'deploy', 'release folder'],
    menu: { path: ['Build'], order: 90, group: 'publish' },
    run: async (ctx) => {
      const path = await resolveProject(argsOf(ctx.args).projectPath);
      if (!path) return void notify({ kind: 'info', title: 'Publish', message: 'Open a solution or project first.' });
      const { openPublishWizard } = await import('./PublishWizard');
      await openPublishWizard(path);
    },
  });

  registerAction({
    id: 'project.publishWindow',
    title: 'Show Publish Window',
    category: 'Build',
    aliases: ['publish log', 'publish output'],
    run: async () => {
      const { useLayout } = await import('@/state/layout.store');
      useLayout.getState().showToolWindow('publish');
    },
  });

  registerAction({
    id: 'project.cancelPublish',
    title: 'Cancel Publish',
    category: 'Build',
    run: async () => {
      const { cancelPublish } = await import('./runner');
      await cancelPublish();
    },
  });
}
