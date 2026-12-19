import { registerAction } from '@/actions/registry';
import { platformReady } from '@/app/services';
import { throttle } from '@/core/async';
import { EditorService } from '@/features/editor/service/EditorService';
import { useGroups } from '@/features/editor/service/groupsStore';
import { useDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { useDiagView, worstFilteredSeverityForPath } from '@/features/diagnostics/view';
import { dirname } from '@/platform/path';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { persistStore } from '@/state/persist';
import type { MenuItem } from '@/ui/menuStore';
import { menuSeparator } from '@/ui/menuStore';
import { installDropHandler, openWorkspace } from '../project/workspaceOpen';
import { useProjects } from '../project/projectStore';
import { loadSession, saveSession, type ExplorerViewId } from '../project/session';
import { templateById } from '../project/templates/library';
import { workspaceWatcher } from '../project/workspaceWatcher';
import { setStartupProject, expandAll, locate, newFolder, newFromTemplate, showProperties } from './commands';
import { registerDecorationProvider } from './decorations';
import { DEFAULT_OPTIONS, useExplorer, type ExplorerOptions } from './explorerStore';
import { explorerTree } from './tree';
import './explorer.css';

const VIEWS: { id: ExplorerViewId; title: string }[] = [
  { id: 'solution', title: 'Solution' },
  { id: 'files', title: 'File System' },
  { id: 'packages', title: 'Packages' },
  { id: 'scratches', title: 'Scratches' },
];

const activeEditorPath = (): string | undefined => {
  const g = useGroups.getState();
  return g.groups[g.focused]?.active ?? undefined;
};

function optionsMenu(): MenuItem[] {
  const o = useExplorer.getState().options;
  const toggle = (id: string, label: string, key: keyof ExplorerOptions, extra?: Partial<MenuItem>): MenuItem => ({
    id, label, checked: !!o[key], run: () => useExplorer.getState().setOption(key, !o[key] as never), ...extra,
  });
  return [
    toggle('opt:select', 'Always Select Opened File', 'alwaysSelectOpened'),
    toggle('opt:hidden', 'Show Hidden Files', 'showHidden'),
    toggle('opt:binobj', 'Show bin/obj Folders', 'showBinObj'),
    toggle('opt:nesting', 'File Nesting', 'nesting'),
    toggle('opt:compact', 'Compact Middle Packages', 'compact'),
    toggle('opt:members', 'Show Members of C# Files', 'showMembers'),
    menuSeparator('opt:s'),
    { id: 'opt:sort', label: 'Sort by', submenu: [
      { id: 'sort:name', label: 'Name', checked: o.sort === 'name', run: () => useExplorer.getState().setOption('sort', 'name') },
      { id: 'sort:type', label: 'Type', checked: o.sort === 'type', run: () => useExplorer.getState().setOption('sort', 'type') },
    ] },
  ];
}

toolWindows.register({
  id: 'explorer', category: 'Project', defaultVisible: true, description: 'Browse the solution, projects and files.',
  title: 'Explorer',
  icon: 'folder',
  anchor: 'left',
  stripeGroup: 'top',
  defaultSize: 300,
  shortcutIndex: 1,
  component: () => import('./ExplorerPanel'),
  viewSwitcher: {
    id: 'explorer-view',
    items: VIEWS,
    useValue: () => useExplorer((s) => s.view),
    onSelect: (id) => useExplorer.getState().setView(id as ExplorerViewId),
  },
  headerActions: [
    { id: 'always-select', title: 'Always Select Opened File', icon: 'eye', run: () => useExplorer.getState().setOption('alwaysSelectOpened', !useExplorer.getState().options.alwaysSelectOpened) },
    { id: 'locate', title: 'Select Opened File (Alt+Home)', icon: 'locate', run: () => void locate(activeEditorPath()) },
    { id: 'expand', title: 'Expand All', icon: 'expand-all', run: () => void expandAll() },
    { id: 'collapse', title: 'Collapse All', icon: 'collapse-all', run: () => useExplorer.getState().setExpandedProgrammatic([]) },
  ],
  optionsMenu,
});


// ---- decorations: diagnostics (git status is plugged in by agent 6 through registerDecorationProvider) ----
registerDecorationProvider({
  id: 'diagnostics',
  decorate: (path) => {
    try {
      const s = worstFilteredSeverityForPath(path);
      return s === 1 ? { color: 'error', underline: 'error' } : s === 2 ? { underline: 'warning' } : undefined;
    } catch {
      return undefined;
    }
  },
  onDidChange: (cb) => {
    const t = throttle(cb, 600);
    const off = [useDiagnostics.subscribe(() => t()), useDiagView.subscribe(() => t())];
    return () => off.forEach((o) => o());
  },
});

// ---- watcher → refresh only the affected, already-loaded directories ----
workspaceWatcher.subscribe((batch) => {
  const dirs = new Set<string>();
  for (const c of batch) {
    dirs.add(dirname(c.path));
    if (c.oldPath) dirs.add(dirname(c.oldPath));
  }
  for (const d of dirs) void explorerTree.refreshDir(d);
});

// ---- session: restore per workspace, save (debounced) on change ----
let currentRoot: string | undefined;
const persist = (): void => {
  if (!currentRoot) return;
  const e = useExplorer.getState();
  const p = useProjects.getState();
  saveSession(currentRoot, { v: 1, view: e.view, expanded: e.expanded, selected: e.selected, startupProject: p.startupProject, unloaded: p.unloaded });
};
useProjects.subscribe((s, prev) => {
  if (s.descriptor !== prev.descriptor) {
    const d = s.descriptor;
    currentRoot = d?.rootDir;
    if (!d) { useExplorer.getState().hydrate({ view: 'solution', expanded: [], selected: [] }); return; }
    void loadSession(d.rootDir).then((sess) => {
      if (currentRoot !== d.rootDir) return;
      const rootId = sess.view === 'files' || d.kind === 'folder' ? `dir:${d.rootDir}` : d.kind === 'project' ? `proj:${d.entryPath}` : 'sln:root';
      // First visit: show the root expanded (Rider does the same).
      const folders = (useProjects.getState().solution?.folders ?? []).slice(0, 12).map((f) => `slnf:${f.id}`);
      useExplorer.getState().hydrate({ view: sess.view, expanded: sess.expanded.length ? sess.expanded : [rootId, ...(rootId === 'sln:root' ? folders : [])], selected: sess.selected });
    });
  } else if (s.startupProject !== prev.startupProject || s.unloaded !== prev.unloaded) persist();
});
useExplorer.subscribe((s, prev) => {
  if (s.view !== prev.view || s.expanded !== prev.expanded || s.selected !== prev.selected) persist();
});
void platformReady.then(() => persistStore(useExplorer, 'explorer.options', (s) => s.options, (saved) => ({ options: { ...DEFAULT_OPTIONS, ...saved } })));

EditorService.onRevealInExplorer(({ path }) => {
  useLayout.getState().showToolWindow('explorer');
  void locate(path);
});
if (typeof window !== 'undefined') installDropHandler();

// ---- actions (ids documented in docs/PROJECT_SYSTEM.md) ----
registerAction({ id: 'explorer.locate', title: 'Select Opened File', category: 'Explorer', defaultKeys: ['Alt+Home'], run: () => locate(activeEditorPath()) });
registerAction({ id: 'explorer.expandAll', title: 'Expand All (Explorer)', category: 'Explorer', run: () => expandAll() });
registerAction({ id: 'explorer.collapseAll', title: 'Collapse All (Explorer)', category: 'Explorer', run: () => useExplorer.getState().setExpandedProgrammatic([]) });
registerAction({ id: 'explorer.toggleAlwaysSelect', title: 'Always Select Opened File', category: 'Explorer', run: () => useExplorer.getState().setOption('alwaysSelectOpened', !useExplorer.getState().options.alwaysSelectOpened) });
registerAction({
  id: 'explorer.newItem', title: 'New Item…', category: 'Explorer',
  run: (ctx) => {
    const a = ctx.args as { dir?: string; templateId?: string } | undefined;
    const def = a?.templateId ? templateById(a.templateId) : undefined;
    if (a?.dir && def) return newFromTemplate(def, a.dir);
  },
});
registerAction({ id: 'explorer.newFolder', title: 'New Folder…', category: 'Explorer', run: (ctx) => { const d = (ctx.args as { dir?: string } | undefined)?.dir; if (d) return newFolder(d); } });
registerAction({ id: 'project.setStartup', title: 'Set as Startup Project', category: 'Project', run: (ctx) => { const p = (ctx.args as { path?: string } | undefined)?.path; if (p) setStartupProject(p); } });
registerAction({ id: 'project.properties', title: 'Project Properties…', category: 'Project', run: (ctx) => { const p = (ctx.args as { path?: string } | undefined)?.path; if (p) return showProperties(p); } });
registerAction({ id: 'workspace.open', title: 'Open Workspace', category: 'File', run: async (ctx) => { const a = ctx.args as { path?: string; asFolder?: boolean } | undefined; if (a?.path) { await openWorkspace(a.path, { asFolder: a.asFolder }); return; }
    // No path (Welcome ▸ Open, File ▸ Open…): ask for a solution / project file. “Open Folder…” is its own action.
    const { platformReady: ready } = await import('@/app/services');
    const picked = await (await ready).dialog.pickFile({
      title: 'Open Solution or Project',
      filters: [
        { name: 'Solutions and projects', extensions: ['sln', 'slnx', 'slnf', 'csproj', 'fsproj', 'vbproj'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (picked) await openWorkspace(picked.replace(/\\/g, '/'));
  },
});
