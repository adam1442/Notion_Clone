import { trackFn } from '@/core/registrationScope';
import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { onDidChange, getSetting } from '@/features/settings/api';
import { openSettings } from '@/features/settings/dialogStore';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { registerExplorerMenuContributor } from '@/features/explorer/menus';
import { notify } from '@/state/notifications.store';
import type { Disposable } from '@/platform/types';
import type { SettingDefinition } from '@/features/settings/types';
import { KEY_APP, KEY_WORKSPACE, listTools, type ExternalTool } from './model';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.externaltools` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** External Tools (agent 27). Each configured tool registers an action `externalTool.<id>` so keymap, Search Everywhere and menus see it. */
  const CAT = ['Tools', 'External Tools'];
  const DEFS: SettingDefinition[] = [
    { key: KEY_APP, type: 'custom', default: [], title: 'External tools (JSON)', description: 'Raw list; the table above is the normal way to edit it.', category: CAT, scope: 'app', group: 'Raw data', order: 90 },
    { key: KEY_WORKSPACE, type: 'custom', default: [], title: 'Workspace external tools (JSON)', description: 'Tools stored with the workspace (asks for trust before the first run).', category: CAT, scope: 'workspace', group: 'Raw data', order: 91 },
    { key: 'externalTools.diffTool', type: 'string', default: '', title: 'Diff / merge tool (tool name or id)', description: 'Used by “Compare Current File with External Tool”. Add WinMerge, Beyond Compare or KDiff3 from the detected tools above, then enter its name here. Not yet wired into the Git panel.', category: CAT, scope: 'app', group: 'Compare', order: 1 },
  ];
  registerSettings(DEFS);
  registerSettingsPage({ path: CAT, title: 'External Tools', keywords: ['external', 'tools', 'macro', 'snoop', 'winmerge', 'wt', 'terminal', 'vs code', 'ilspy', 'notepad++'], load: () => import('./ToolsPage'), showForm: true });

  let registered: Disposable[] = [];
  let lastSig = '';
  function sync(): void {
    const tools = listTools();
    const sig = JSON.stringify(tools);
    if (sig === lastSig) return;
    lastSig = sig;
    registered.forEach((d) => d.dispose());
    registered = tools.map((t, i) => registerAction({
      id: `externalTool.${t.id}`, title: t.name, category: 'External Tools', aliases: ['external tool', t.program], icon: 'run',
      menu: t.inToolsMenu ? { path: ['Tools', 'External Tools'], order: 100 + i, group: 'external' } : undefined,
      run: async (_ctx, args) => { const run = await import('./runner'); await run.runTool(t, { path: (args as { path?: string } | undefined)?.path }); },
    }));
  }
  sync();
  // The per-tool actions are created from a setting, so they are not in the scope: release them with the plugin.
  trackFn(() => { registered.forEach((d) => d.dispose()); registered = []; lastSig = ''; });
  onDidChange(KEY_APP, sync);
  onDidChange(KEY_WORKSPACE, sync);

  registerAction({ id: 'externalTools.manage', title: 'Configure External Tools…', category: 'External Tools', menu: { path: ['Tools', 'External Tools'], order: 1, group: 'external-manage' }, run: () => openSettings('Tools ▸ External Tools') });
  registerAction({ id: 'externalTools.rerun', title: 'Run Last External Tool', category: 'External Tools', menu: { path: ['Tools', 'External Tools'], order: 2, group: 'external-manage' },
    run: async () => { const run = await import('./runner'); const l = run.lastRun(); if (!l) return void notify({ kind: 'info', title: 'No external tool has been run yet', timeoutMs: 2500 }); await run.runTool(l.tool, l.input); } });
  registerAction({ id: 'externalTools.compare', title: 'Compare Current File with External Tool…', category: 'External Tools', aliases: ['winmerge', 'beyond compare', 'kdiff3', 'diff'], menu: { path: ['Tools', 'External Tools'], order: 3, group: 'external-manage' },
    run: async (ctx) => {
      const path = (ctx.args as { path?: string } | undefined)?.path;
      const want = getSetting<string>('externalTools.diffTool').trim().toLowerCase();
      const tool = want ? listTools().find((t) => t.id === want || t.name.toLowerCase() === want) : undefined;
      if (!tool) return void notify({ kind: 'info', title: 'No diff tool configured', message: 'Add a diff tool under Settings ▸ Tools ▸ External Tools and enter its name in “Diff / merge tool”.', timeoutMs: 5000 });
      await (await import('./runner')).runTool(tool, path ? { path } : {});
    } });

  const submenu = (flag: 'inExplorerMenu' | 'inEditorMenu', path?: string): { id: string; label: string; submenu: { id: string; label: string; run(): void }[] }[] => {
    const tools = listTools().filter((t: ExternalTool) => t[flag]);
    if (!tools.length) return [];
    return [{ id: 'xt:menu', label: 'External Tools', submenu: tools.map((t) => ({ id: `xt:${t.id}`, label: t.name, run: () => void import('./runner').then((m) => m.runTool(t, { path })) })) }];
  };
  registerExplorerMenuContributor('externalTools', (nodes) => (nodes.length === 1 && nodes[0].path ? submenu('inExplorerMenu', nodes[0].path) : []));
  registerEditorMenuContributor(() => submenu('inEditorMenu'));
}
