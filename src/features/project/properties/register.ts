import { registerAction } from '@/actions/registry';
import { registerSettings } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { MSBUILD_DEFINITIONS } from '../msbuildxml/settings';
import { wireMsbuildLanguage } from '../msbuildxml/lazy';

/**
 * Project Properties editor + MSBuild IntelliSense (agent 22). Startup cost: setting definitions, a tool-window
 * descriptor and two document-event listeners. The panel, the language host and the JSON helpers load on demand.
 */
registerSettings(MSBUILD_DEFINITIONS);
wireMsbuildLanguage();

toolWindows.register({
  id: 'project-properties', category: 'Project', defaultVisible: false, description: 'Edit project properties (.csproj) in a form.',
  title: 'Project Properties',
  icon: 'settings',
  anchor: 'bottom',
  stripeGroup: 'bottom',
  defaultSize: 480,
  component: () => import('./PropertiesPanel'),
});

interface Args { projectPath?: string; page?: string }
const argsOf = (x: unknown): Args => (x && typeof x === 'object' ? (x as Args) : {});

/** Project under the Explorer selection, else the startup project, else the first project. */
async function resolveProject(explicit?: string): Promise<string | undefined> {
  if (explicit) return explicit;
  const [{ useExplorer }, { explorerTree }, { useProjects }] = await Promise.all([import('@/features/explorer/explorerStore'), import('@/features/explorer/tree'), import('../projectStore')]);
  for (const id of useExplorer.getState().selected) {
    const n = explorerTree.get(id);
    const p = n?.kind === 'project' ? n.path : n?.projectPath;
    if (p) return p;
  }
  const s = useProjects.getState();
  return s.startupProject ?? s.refs[0]?.path;
}

async function openEditor(explicit: string | undefined, page?: string): Promise<void> {
  const path = await resolveProject(explicit);
  if (!path) { notify({ kind: 'info', title: 'Project Properties', message: 'Open a solution or project first.' }); return; }
  const { usePropsEditor } = await import('./store');
  usePropsEditor.getState().open(path, page);
  useLayout.getState().showToolWindow('project-properties');
}

registerAction({
  id: 'project.openProperties',
  title: 'Project Properties…',
  category: 'Project',
  icon: 'settings',
  keys: { rider: ['Alt+Enter'], vs: ['Alt+Enter'] },
  when: 'explorerFocus',
  aliases: ['csproj', 'target framework', 'nullable', 'project settings'],
  menu: { path: ['Tools'], order: 40, group: 'project' },
  run: (ctx) => openEditor(argsOf(ctx.args).projectPath, argsOf(ctx.args).page),
});

registerAction({
  id: 'project.editLaunchSettings',
  title: 'Edit Launch Settings…',
  category: 'Project',
  aliases: ['launchSettings.json', 'launch profiles', 'environment variables'],
  menu: { path: ['Tools'], order: 41, group: 'project' },
  run: (ctx) => openEditor(argsOf(ctx.args).projectPath, 'launch'),
});

registerAction({
  id: 'project.openPropertiesTool',
  title: 'Project Properties',
  category: 'Tool Windows',
  run: () => openEditor(undefined),
});
