import { registerAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { SAMPLE_ROOT } from '@/demo/constants';

/** Foundation actions. Later agents register their own in `features/<name>/register.ts`. */
export function registerCoreActions(): void {
  registerAction({
    id: 'view.toggleTheme',
    title: 'Toggle Theme',
    category: 'View',
    run: () => {
      const s = useSettings.getState();
      s.setTheme(s.theme === 'dark' ? 'light' : 'dark');
    },
  });
  registerAction({
    id: 'view.hideAllToolWindows',
    title: 'Hide All Tool Windows',
    category: 'View',
    defaultKeys: ['Ctrl+Shift+F12'],
    run: () => useLayout.getState().hideAll(),
  });
  registerAction({
    id: 'workspace.openDemo',
    title: 'Open Demo Workspace',
    category: 'File',
    run: async () => {
      await useWorkspace.getState().openWorkspace(`${SAMPLE_ROOT}/SampleSolution.sln`);
      useLayout.getState().showToolWindow('explorer');
    },
  });
  const demos: [string, string, string][] = [
    ['workspace.openDemo.slnx', 'Open Demo .slnx (CPM, web, WPF, tests)', '/WebShop/Shop.slnx'],
    ['workspace.openDemo.project', 'Open Demo Solution-less Project', '/Loose/Loose.csproj'],
    ['workspace.openDemo.folder', 'Open Demo Plain Folder', '/PlainFolder'],
    ['workspace.openDemo.choose', 'Open Demo Folder With Several Solutions (chooser)', '/SampleSolution'],
    ['workspace.openDemo.filter', 'Open Demo Solution Filter (.slnf)', '/SampleSolution/AppOnly.slnf'],
  ];
  for (const [id, title, rel] of demos) {
    registerAction({
      id, title, category: 'File',
      run: async () => {
        await useWorkspace.getState().openWorkspace(`C:/Demo${rel}`);
        useLayout.getState().showToolWindow('explorer');
      },
    });
  }
  registerAction({
    id: 'workspace.openFolder',
    title: 'Open Folder…',
    category: 'File',
    run: async () => {
      const folder = await platform().dialog.pickFolder({ title: 'Open Folder' });
      if (folder) await useWorkspace.getState().openWorkspace(folder);
    },
  });
  registerAction({
    id: 'workspace.close',
    title: 'Close Project',
    category: 'File',
    run: () => useWorkspace.getState().closeWorkspace(),
  });

  for (const d of toolWindows.list()) {
    registerAction({
      id: `toolWindow.toggle.${d.id}`,
      title: `Tool Window: ${d.title}`,
      category: 'View',
      aliases: [`toggle ${d.title}`, `open ${d.title}`, `show ${d.title}`, 'tool window'],
      icon: d.icon,
      defaultKeys: d.shortcutIndex !== undefined ? [`Alt+${d.shortcutIndex}`] : undefined,
      run: () => useLayout.getState().toggleToolWindow(d.id),
    });
  }
}
