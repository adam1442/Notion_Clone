import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
/** Context-menu models for Explorer nodes. Commands owned by other agents go through dispatch(actionId). */
import type { MenuItem } from '@/ui/menuStore';
import { menuSeparator } from '@/ui/menuStore';
import { platform } from '@/app/services';
import { EditorService } from '../editor/service/EditorService';
import { useExplorer } from './explorerStore';
import { useProjects } from '../project/projectStore';
import { partitionTemplates } from '../project/templates/library';
import type { TemplateDef } from '../project/templates/types';
import type { ExpNode } from './nodes';
import { generatedNodeMenu } from '../generated/menu';
import { beginRename, copyNodes, copyPathVariant, copyText, deleteNodes, dirOfNode, dispatch, expandChildren, newFolder, newFromTemplate, nodePaths, openNode, pasteInto, projectOfNode, removeFromSolution, revealInOs, setStartupProject, showProperties, toggleUnload } from './commands';

const sym = (def: TemplateDef): string => def.icon;
const tItem = (def: TemplateDef, dir: string): MenuItem => ({ id: `new:${def.id}`, label: def.title, symbol: sym(def), run: () => void newFromTemplate(def, dir) });

/** Shown directly in New ▸ (not buried in a category): localization resources and the free-extension file. */
const TOP_LEVEL: ReadonlySet<string> = new Set(['config.resx', 'config.resxSet', 'general.file']);

/** New ▸ (Rider style): applicable templates by category, then everything else under "More Templates". */
export function newSubmenu(node: ExpNode): MenuItem[] {
  const dir = dirOfNode(node);
  if (!dir) return [];
  const { applicable, other } = partitionTemplates(projectOfNode(node));
  const cats = ['C#', 'ASP.NET Core', 'WPF / WinForms', 'Config'] as const;
  const out: MenuItem[] = [];
  const cs = applicable.filter((t) => t.category === 'C#' && t.id !== 'cs.empty' && t.id !== 'cs.globalUsings');
  out.push(...cs.slice(0, 7).map((t) => tItem(t, dir)));
  const csMore = [...cs.slice(7), ...applicable.filter((t) => t.id === 'cs.empty' || t.id === 'cs.globalUsings')];
  if (csMore.length) out.push({ id: 'new:csmore', label: 'More C#', submenu: csMore.map((t) => tItem(t, dir)) });
  for (const c of cats.slice(1)) {
    const items = applicable.filter((t) => t.category === c && !TOP_LEVEL.has(t.id));
    if (items.length) out.push({ id: `new:cat:${c}`, label: c, submenu: items.map((t) => tItem(t, dir)) });
  }
  out.push(menuSeparator('new:s1'));
  for (const id of TOP_LEVEL) { const t = applicable.find((a) => a.id === id); if (t) out.push(tItem(t, dir)); }
  out.push({ id: 'new:folder', label: 'Folder', symbol: 'folder', run: () => void newFolder(dir) });
  if (other.length) out.push(menuSeparator('new:s2'), { id: 'new:other', label: 'Other Templates', submenu: other.filter((t) => t.id !== 'general.folder' && !TOP_LEVEL.has(t.id)).map((t) => tItem(t, dir)) });
  return out;
}

function addSubmenu(node: ExpNode): MenuItem[] {
  const dir = dirOfNode(node);
  const items: MenuItem[] = [];
  if (dir && node.kind !== 'solution' && node.kind !== 'solutionFolder') {
    items.push({ id: 'add:item', label: 'New Item', submenu: newSubmenu(node) }, { id: 'add:folder', label: 'New Folder', icon: 'folder', run: () => void newFolder(dir) }, menuSeparator('add:s'));
  }
  items.push(
    { id: 'add:existing', label: 'Existing Project…', run: () => dispatch('solution.addExistingProject', { path: node.path }, 'agent 5/8 (solution editing)') },
    { id: 'add:newproj', label: 'New Project…', run: () => dispatch('project.newProject', { solutionDir: dir }, 'agent 8 (New Project dialog)') },
    { id: 'add:nuget', label: 'NuGet Package…', run: () => dispatch('nuget.manage', { projectPath: node.projectPath ?? node.path }, 'agent 5 (NuGet)') },
  );
  return items;
}

const copyPathMenu = (path: string): MenuItem => ({
  id: 'copypath', label: 'Copy Path', icon: 'copy',
  submenu: [
    { id: 'cp:abs', label: 'Absolute Path', run: () => void copyPathVariant(path, 'absolute') },
    { id: 'cp:rel', label: 'Path From Repository Root', run: () => void copyPathVariant(path, 'relative') },
    { id: 'cp:name', label: 'File Name', run: () => void copyPathVariant(path, 'name') },
  ],
});

const gitMenu = (path: string): MenuItem => ({
  id: 'git', label: 'Git',
  submenu: [
    { id: 'git:add', label: 'Add', run: () => dispatch('git.addPath', { path }, 'agent 6 (Git)') },
    { id: 'git:rollback', label: 'Roll Back…', run: () => dispatch('git.rollbackPath', { path }, 'agent 6 (Git)') },
    { id: 'git:history', label: 'Show History', run: () => dispatch('git.historyPath', { path }, 'agent 6 (Git)') },
    { id: 'git:annotate', label: 'Annotate', run: () => dispatch('git.annotatePath', { path }, 'agent 6 (Git)') },
  ],
});

const editItems = (nodes: ExpNode[], node: ExpNode, pasteDir: string | undefined): MenuItem[] => {
  const hasClip = !!useExplorer.getState().clipboard;
  const paths = nodePaths(nodes);
  return [
    { id: 'cut', label: 'Cut', shortcut: 'Ctrl+X', disabled: paths.length === 0, run: () => copyNodes(nodes, 'cut') },
    { id: 'copy', label: 'Copy', shortcut: 'Ctrl+C', disabled: paths.length === 0, run: () => copyNodes(nodes, 'copy') },
    { id: 'paste', label: 'Paste', shortcut: 'Ctrl+V', disabled: !hasClip || !pasteDir, run: () => pasteDir && void pasteInto(pasteDir) },
    menuSeparator('e1'),
    { id: 'rename', label: 'Rename…', shortcut: 'F2', disabled: nodes.length !== 1 || paths.length === 0, run: () => beginRename(node) },
    { id: 'delete', label: 'Delete', shortcut: 'Del', danger: true, disabled: paths.length === 0, run: () => void deleteNodes(nodes) },
  ];
};

function buildBaseMenu(nodes: ExpNode[]): MenuItem[] {
  const node = nodes[0];
  if (!node) return [];
  if (nodes.length > 1) {
    const paths = nodePaths(nodes);
    return [...editItems(nodes, node, undefined), menuSeparator('m1'), { id: 'cpall', label: 'Copy Paths', icon: 'copy', run: () => void copyText(paths.join('\n')) }];
  }
  const path = node.path;
  const proj = node.projectPath ?? (node.kind === 'project' ? node.path : undefined);
  const ps = useProjects.getState();
  const tail = (p: string): MenuItem[] => [
    menuSeparator('t1'),
    { id: 'term', label: 'Open in Terminal', icon: 'terminal', run: () => dispatch('terminal.openAt', { path: p }, 'agent 5 (Terminal)') },
    { id: 'reveal', label: platform().system.capabilities.nativeFs ? 'Reveal in File Manager' : 'Reveal in OS Explorer', run: () => revealInOs(p) },
    copyPathMenu(p),
    menuSeparator('t2'),
    { id: 'lh', label: 'Local History', submenu: [
      { id: 'lh:show', label: 'Show History', run: () => dispatch('history.show', { path: p }, 'agent 20 (Local History)') },
      { id: 'lh:recent', label: 'Recent Changes…', run: () => dispatch('history.recent', { path: p }, 'agent 20 (Local History)') },
      { id: 'lh:deleted', label: 'Recover Deleted Files…', run: () => dispatch('history.recoverDeleted', { path: p }, 'agent 20 (Local History)') },
    ] },
    { id: 'cleanup', label: 'Cleanup Code…', run: () => dispatch('cleanup.show', { path: p }, 'agent 20 (Cleanup)') },
  ];

  switch (node.kind) {
    case 'solution':
      return [
        { id: 'add', label: 'Add', icon: 'plus', submenu: addSubmenu(node) },
        menuSeparator('s1'),
        { id: 'build', label: 'Build Solution', icon: 'build', run: () => dispatch('build.solution', {}, 'agent 5 (Build)') },
        { id: 'rebuild', label: 'Rebuild Solution', run: () => dispatch('build.rebuildSolution', {}, 'agent 5 (Build)') },
        { id: 'clean', label: 'Clean Solution', run: () => dispatch('build.cleanSolution', {}, 'agent 5 (Build)') },
        { id: 'restore', label: 'Restore NuGet Packages', run: () => dispatch('nuget.restore', {}, 'agent 5 (NuGet)') },
        ...(path ? [{ id: 'edit', label: `Edit ${path.slice(path.lastIndexOf('/') + 1)}`, run: () => openNode({ ...node, kind: 'file' }) }, ...tail(path)] : []),
      ];
    case 'solutionFolder':
      return [{ id: 'add', label: 'Add', icon: 'plus', submenu: addSubmenu(node) }];
    case 'project': {
      const p = node.path as string;
      const unloaded = !!node.data?.unloaded;
      return [
        { id: 'add', label: 'Add', icon: 'plus', submenu: addSubmenu(node) },
        menuSeparator('p1'),
        { id: 'build', label: 'Build', icon: 'build', disabled: unloaded, run: () => dispatch('build.project', { projectPath: p }, 'agent 5 (Build)') },
        { id: 'publish', label: 'Publish…', icon: 'upload', disabled: unloaded, run: () => dispatch('project.publish', { projectPath: p }, 'publish wizard') },
        { id: 'rebuild', label: 'Rebuild', disabled: unloaded, run: () => dispatch('build.rebuildProject', { projectPath: p }, 'agent 5 (Build)') },
        { id: 'clean', label: 'Clean', disabled: unloaded, run: () => dispatch('build.cleanProject', { projectPath: p }, 'agent 5 (Build)') },
        menuSeparator('p2'),
        { id: 'run', label: 'Run', icon: 'run', disabled: unloaded, run: () => dispatch('run.project', { projectPath: p }, 'agent 5 (Run)') },
        { id: 'debug', label: 'Debug', icon: 'bug', disabled: unloaded, run: () => dispatch('debug.project', { projectPath: p }, 'agent 5 (Debug)') },
        { id: 'profile', label: 'Profile this project', icon: 'history', disabled: unloaded, run: () => dispatch('profiler.profileProject', { projectPath: p }, 'profiler') },
        { id: 'startup', label: 'Set as Startup Project', checked: ps.startupProject === p, disabled: unloaded, run: () => setStartupProject(p) },
        menuSeparator('p3'),
        { id: 'edit', label: `Edit ${p.slice(p.lastIndexOf('/') + 1)}`, run: () => openNode({ ...node, kind: 'file' }) },
        { id: 'unload', label: unloaded ? 'Reload Project' : 'Unload Project', run: () => toggleUnload(p) },
        ...(ps.solution ? [{ id: 'remove', label: 'Remove from Solution…', danger: true, run: () => void removeFromSolution(node) }] : []),
        ...tail(p),
        menuSeparator('p4'),
        { id: 'props', label: 'Properties…', shortcut: 'Alt+Enter', run: () => dispatch('project.openProperties', { projectPath: p }, 'project properties') },
        { id: 'launch', label: 'Edit Launch Settings…', run: () => dispatch('project.editLaunchSettings', { projectPath: p }, 'project properties') },
        { id: 'info', label: 'Project Info…', run: () => void showProperties(p) },
      ];
    }
    case 'dir': case 'root': {
      const d = node.path as string;
      return [
        { id: 'new', label: 'New', icon: 'plus', submenu: newSubmenu(node) },
        menuSeparator('d1'),
        ...editItems(nodes, node, d),
        menuSeparator('d2'),
        { id: 'expand', label: 'Expand Children', run: () => expandChildren(node, true) },
        { id: 'collapse', label: 'Collapse Children', run: () => expandChildren(node, false) },
        menuSeparator('d3'),
        { id: 'find', label: 'Find in Files…', icon: 'search', run: () => dispatch('search.findInPath', { path: d }, 'agent 7 (Search)') },
        gitMenu(d),
        ...tail(d),
      ];
    }
    case 'file': {
      const f = node.path as string;
      const dir = dirOfNode(node);
      return [
        { id: 'open', label: 'Open', run: () => openNode(node) },
        { id: 'openwith', label: 'Open With', submenu: openWithMenu(f) },
        menuSeparator('f1'),
        ...editItems(nodes, node, dir),
        menuSeparator('f2'),
        { id: 'compare', label: 'Compare with…', run: () => dispatch('diff.compareWith', { path: f }, 'agent 6 (Git/Diff)') },
        ...(/\.resx$/i.test(f) ? [
          { id: 'resx-xml', label: 'Open as XML / Grid (toggle)', run: () => dispatch('resx.toggleView', { path: f }, 'resx editor') },
          { id: 'resx-gen', label: 'Generate Designer', run: () => dispatch('resx.generateDesigner', { path: f }, 'resx editor') },
          { id: 'resx-miss', label: 'Find Missing Translations…', run: () => dispatch('resx.findMissing', { path: f }, 'resx editor') },
          { id: 'resx-unused', label: 'Find Unused Resources…', run: () => dispatch('resx.findUnused', { path: f }, 'resx editor') },
        ] : []),
        ...(/(^|[\\/])\.editorconfig$/i.test(f) ? [
          { id: 'ec-visual', label: 'Open in Visual .editorconfig Editor', run: () => dispatch('editorconfig.openVisual', { path: f }, 'editorconfig') },
        ] : []),
        ...(/\.xaml$/i.test(f) ? [
          { id: 'xaml-preview', label: 'Preview XAML', run: () => dispatch('xaml.preview.open', { path: f }, 'xaml preview') },
          { id: 'xaml-regen', label: 'Regenerate XAML Code', run: () => dispatch('xaml.regenerateGeneratedCode', { path: f }, 'xaml code-behind') },
        ] : []),
        gitMenu(f),
        ...tail(f),
      ];
    }
    case 'package':
      return [
        { id: 'upd', label: 'Update…', run: () => dispatch('nuget.updatePackage', { projectPath: proj, id: node.data?.packageId, version: node.data?.version }, 'agent 5 (NuGet)') },
        { id: 'rm', label: 'Remove', danger: true, run: () => dispatch('nuget.removePackage', { projectPath: proj, id: node.data?.packageId }, 'agent 5 (NuGet)') },
        menuSeparator('k1'),
        { id: 'web', label: 'Open on nuget.org', run: () => void platform().system.openExternal(`https://www.nuget.org/packages/${node.data?.packageId}${node.data?.version ? `/${node.data.version}` : ''}`) },
        { id: 'cpid', label: 'Copy Package ID', icon: 'copy', run: () => void copyText(String(node.data?.packageId ?? node.name)) },
      ];
    case 'packages': case 'deps':
      return [{ id: 'nuget', label: 'Manage NuGet Packages…', run: () => dispatch('nuget.manage', { projectPath: proj }, 'agent 5 (NuGet)') }];
    case 'projectRef':
      return [
        { id: 'reveal', label: 'Select in Solution View', run: () => openNode(node) },
        { id: 'rmref', label: 'Remove Reference', danger: true, run: () => dispatch('project.removeReference', { projectPath: proj, reference: path }, 'agent 5') },
      ];
    default:
      return [];
  }
}

/** “Open With” ▸ text editor (several encodings) or the OS default application. */
function openWithMenu(path: string): MenuItem[] {
  const enc = (label: string, id: 'utf-8' | 'windows-1256' | 'utf-16le'): MenuItem => ({
    id: `enc-${id}`, label,
    run: () => void EditorService.openFile(path).then(() => (id === 'utf-8' ? undefined : EditorService.reload(path, id))),
  });
  return [
    { id: 'text', label: 'Text Editor', run: () => void EditorService.openFile(path) },
    enc('Text Editor — Windows-1256 (Arabic/Persian)', 'windows-1256'),
    enc('Text Editor — UTF-16 LE', 'utf-16le'),
    menuSeparator('ow1'),
    { id: 'system', label: 'System Default Application', run: () => void platform().system.openExternal(`file:///${path.replace(/\\/g, '/')}`) },
    { id: 'reveal', label: 'Show in OS File Manager', run: () => void platform().system.revealInOsExplorer(path) },
  ];
}

/** Features (decompiler, external tools …) append items to the Explorer context menu without editing the builder above. */
type MenuContributor = (nodes: ExpNode[]) => MenuItem[];
const contributors = new Map<string, MenuContributor>();
export function registerExplorerMenuContributor(id: string, fn: MenuContributor): Disposable {
  contributors.set(id, fn);
  return track(toDisposable(() => { if (contributors.get(id) === fn) contributors.delete(id); }));
}
export const listExplorerMenuContributorIds = (): string[] => Array.from(contributors.keys());

export function buildMenu(nodes: ExpNode[]): MenuItem[] {
  if (nodes.length && nodes.every((n) => n.data?.generated || (n.kind === 'generated' && !n.data?.root))) return generatedNodeMenu(nodes);
  const base = buildBaseMenu(nodes);
  const extra: MenuItem[] = [];
  for (const [id, fn] of contributors) {
    try { const items = fn(nodes); if (items.length) extra.push(menuSeparator(`x:${id}`), ...items); } catch { /* a faulty contributor must not break the menu */ }
  }
  return extra.length ? [...base, ...extra] : base;
}
