/** Explorer commands. Actions owned by other agents are dispatched by id (see docs/PROJECT_SYSTEM.md "Action ids"). */
import { getSetting } from '@/features/settings/api';
import { executeAction } from '@/actions/registry';
import { platform, platformReady } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { writeText } from '@/platform/fsUtils';
import { basename, dirname, isUnder, join, normalizeKey, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { confirmDialog } from '../project/dialogs';
import { fileIndex } from '../project/fileIndex';
import { modelFor, useProjects } from '../project/projectStore';
import { projectService } from '../project/projectService';
import { removeProjectFromSolutionText } from '../project/solutionEdit';
import type { ProjectModel } from '../project/types';
import type { TemplateDef } from '../project/templates/types';
import { promptDialog, showDiffPreview, showNewItem, showProjectProperties, showRefactor } from './dialogsUi';
import { useExplorer } from './explorerStore';
import { copyEntry, deleteEntries, moveEntry, renameEntry, retargetOpenTabs } from './fileOps';
import { idOfDir, idOfFile, type ExpNode } from './nodes';
import { applyRefactor, planRefactor } from './refactor';
import { explorerTree } from './tree';
import { writeClipboard } from '@/ui/clipboard';

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const fail = (title: string, e: unknown): void => void notify({ kind: 'error', title, message: errText(e) });

/** Dispatches an action owned by another agent; tells the user when nobody implemented it yet. */
export function dispatch(id: string, args: unknown, owner: string): void {
  void executeAction(id, args, 'menu').then((ok) => {
    if (!ok) notify({ kind: 'info', title: 'Not available yet', message: `“${id}” is implemented by ${owner}.`, timeoutMs: 3000 });
  });
}

export function dirOfNode(n: ExpNode): string | undefined {
  switch (n.kind) {
    case 'dir': case 'root': return n.path;
    case 'file': case 'project': return n.path ? dirname(n.path) : undefined;
    case 'solution': return useWorkspace.getState().root;
    case 'solutionFolder': return useWorkspace.getState().root;
    default: return n.projectPath ? dirname(n.projectPath) : undefined;
  }
}

export function projectOfNode(n: ExpNode): ProjectModel | undefined {
  if (n.projectPath) return modelFor(n.projectPath);
  const d = dirOfNode(n);
  return d ? projectService.getProjectForFile(join(d, 'x')) : undefined;
}

export const nodePaths = (nodes: ExpNode[]): string[] => nodes.filter((n) => (n.kind === 'file' || n.kind === 'dir') && n.path && !n.data?.solutionItem).map((n) => n.path as string);

export async function newFromTemplate(def: TemplateDef, dir: string): Promise<void> {
  if (def.fixedName) {
    const { createFromTemplate } = await import('../project/newItem');
    try { await createFromTemplate({ template: def, targetDir: dir, name: def.fileNameDefault }); } catch (e) { fail(`Cannot create ${def.title}`, e); }
    await explorerTree.refreshDir(dir);
    return;
  }
  const ok = await showNewItem(def, dir);
  if (ok) await explorerTree.refreshDir(dir);
}

export async function newFolder(dir: string): Promise<void> {
  const { TEMPLATES } = await import('../project/templates/library');
  const def = TEMPLATES.find((t) => t.id === 'general.folder');
  if (def) await newFromTemplate(def, dir);
}

export function openNode(n: ExpNode): void {
  if (n.kind === 'file' && n.path) void EditorService.openFile(n.path);
  else if (n.kind === 'project' && n.path) {
    if (getSetting<boolean>('project.openEditorOnDoubleClick')) dispatch('project.openProperties', { projectPath: n.path }, 'project properties');
    else void EditorService.openFile(n.path);
  }
  else if (n.kind === 'member' && typeof n.data?.file === 'string') void EditorService.openFile(n.data.file, { line: Number(n.data.line) || 1, column: Number(n.data.col) || 1 });
  else if (n.kind === 'more' && n.path) void promptDialog({ title: 'Filter folder', label: `Show only names containing (folder has more than 5 000 entries):`, ok: 'Filter' }).then((t) => (t === undefined ? undefined : explorerTree.setFilter(n.path as string, t.trim())));
  else if (n.kind === 'projectRef' && n.path) explorerTree.get(`proj:${n.path}`) && useExplorer.getState().requestReveal(`proj:${n.path}`);
}

export const beginRename = (n: ExpNode): void => {
  if (n.data?.generated) return;
  if ((n.kind === 'file' || n.kind === 'dir') && n.path && !n.data?.solutionItem) useExplorer.getState().setEditing(n.id);
};

/** Wraps a rename/move with the "Adjust namespaces / rename type" preview; resolves the final path or undefined when cancelled. */
async function withRefactor(oldPath: string, newPath: string, isDir: boolean, op: () => Promise<string>, back: (from: string) => Promise<void>): Promise<string | undefined> {
  let plan = null;
  try { plan = await planRefactor(oldPath, newPath, isDir); } catch { plan = null; }
  const choice = plan ? await showRefactor(plan, oldPath, newPath) : 'skip';
  if (!choice) return undefined;
  const result = await op();
  if (!plan || choice === 'skip') return result;
  const map = (p: string): string => (isUnder(oldPath, p, true) ? newPath + p.slice(oldPath.length) : p);
  const r = await applyRefactor(plan, choice, map);
  notify({
    kind: 'success', title: 'Refactoring applied', timeoutMs: 12000,
    message: `${r.changed} file(s) updated (${r.via === 'lsp' ? 'type via language server' : 'text-based'}).`,
    actions: [{ label: 'Undo', run: () => void r.undo().then(() => back(result)).then(() => refreshAround(oldPath, newPath)).catch((e) => fail('Undo failed', e)) }],
  });
  return result;
}

async function refreshAround(...paths: string[]): Promise<void> {
  for (const d of new Set(paths.map((p) => dirname(p)))) await explorerTree.refreshDir(d);
}

export async function commitRename(n: ExpNode, name: string): Promise<void> {
  useExplorer.getState().setEditing(null);
  const old = n.path;
  const next = name.trim();
  if (!old || !next || next === basename(old)) return;
  if (/[<>:"|?*\\/\u0000-\u001f]/.test(next)) { notify({ kind: 'warning', title: 'Invalid name', message: 'The name contains invalid characters.' }); return; }
  const target = join(dirname(old), next);
  try {
    const done = await withRefactor(old, target, n.kind === 'dir', () => renameEntry(old, next), async (from) => { await renameEntry(from, basename(old)); });
    if (!done) return;
    await refreshAround(old);
    useExplorer.getState().setSelected([n.kind === 'dir' ? idOfDir(done) : idOfFile(done)]);
  } catch (e) { fail('Rename failed', e); }
}

export async function deleteNodes(all: ExpNode[]): Promise<void> {
  const nodes = all.filter((n) => !n.data?.generated);
  const paths = nodePaths(nodes);
  if (paths.length === 0) return;
  const label = paths.length === 1 ? `“${basename(paths[0])}”` : `${paths.length} items`;
  const ok = !getSetting<boolean>('explorer.confirmDelete') || await confirmDialog({ title: 'Delete', message: `Delete ${label}? This cannot be undone from the Explorer.`, confirmLabel: 'Delete' });
  if (!ok) return;
  try {
    await deleteEntries(paths, true);
    await refreshAround(...paths);
  } catch (e) { fail('Delete failed', e); }
}

export function copyNodes(nodes: ExpNode[], mode: 'copy' | 'cut'): void {
  const paths = nodePaths(nodes);
  if (paths.length) useExplorer.getState().setClipboard({ mode, paths });
}

export async function pasteInto(destDir: string): Promise<void> {
  const clip = useExplorer.getState().clipboard;
  if (!clip) return;
  try {
    for (const src of clip.paths) {
      if (clip.mode === 'copy') await copyEntry(src, destDir);
      else {
        const target = join(destDir, basename(src));
        const st = await (await platformReady).fs.stat(src);
        await withRefactor(src, target, st?.kind === 'dir', () => moveEntry(src, destDir), async (from) => { await moveEntry(from, dirname(src)); });
      }
    }
    if (clip.mode === 'cut') useExplorer.getState().setClipboard(null);
    await refreshAround(join(destDir, 'x'), ...clip.paths);
  } catch (e) { fail('Paste failed', e); }
}

/** Drag & drop move with a confirmation. */
export async function dropInto(paths: string[], destDir: string, copy: boolean): Promise<void> {
  const movable = paths.filter((p) => normalizeKey(dirname(p)) !== normalizeKey(destDir) && !isUnder(p, destDir, true));
  if (movable.length === 0) return;
  const what = movable.length === 1 ? `“${basename(movable[0])}”` : `${movable.length} items`;
  const ok = await confirmDialog({ title: copy ? 'Copy' : 'Move', message: `${copy ? 'Copy' : 'Move'} ${what} to “${basename(destDir)}”?`, confirmLabel: copy ? 'Copy' : 'Move' });
  if (!ok) return;
  useExplorer.getState().setClipboard({ mode: copy ? 'copy' : 'cut', paths: movable });
  await pasteInto(destDir);
}

export function setStartupProject(path: string): void {
  useProjects.getState().setStartup(path);
  notify({ kind: 'info', title: 'Startup project', message: basename(path), timeoutMs: 2000 });
}

export function toggleUnload(path: string): void {
  const s = useProjects.getState();
  s.setUnloaded(s.unloaded.includes(path) ? s.unloaded.filter((p) => p !== path) : [...s.unloaded, path]);
  explorerTree.rebuild();
}

export async function copyText(text: string): Promise<void> {
  if (!(await writeClipboard(text))) notify({ kind: 'warning', title: 'Clipboard unavailable', message: text });
}

export function copyPathVariant(path: string, how: 'absolute' | 'relative' | 'name'): Promise<void> {
  const root = useWorkspace.getState().root ?? dirname(path);
  return copyText(how === 'absolute' ? path : how === 'relative' ? relative(root, path) : basename(path));
}

export const revealInOs = (path: string): void => void platform().system.revealInOsExplorer(path).catch((e) => fail('Reveal failed', e));

export async function showProperties(projectPath: string): Promise<void> {
  const m = modelFor(projectPath) ?? (await projectService.loadProject(projectPath));
  await showProjectProperties(m);
}

/** Edits the .sln/.slnx after a textual preview of exactly what is removed. */
export async function removeFromSolution(n: ExpNode): Promise<void> {
  const { solution } = useProjects.getState();
  if (!solution || n.kind !== 'project' || !n.path) return;
  const solPath = solution.format === 'slnf' ? (solution.filterOf as string) : solution.path;
  const ref = solution.projects.find((p) => p.path === n.path);
  const fs = (await platformReady).fs;
  const original = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await fs.readBytes(solPath));
  const guid = ref && solution.format === 'sln' ? ref.id : undefined;
  const { text, removed } = removeProjectFromSolutionText(original, solPath, n.path, guid);
  if (removed.length === 0) { notify({ kind: 'warning', title: 'Nothing to remove', message: `${n.name} was not found in ${basename(solPath)}.` }); return; }
  const ok = await showDiffPreview({ title: `Remove ${n.name} from Solution`, intro: `These lines will be removed from ${basename(solPath)} (project files stay on disk):`, removed });
  if (!ok) return;
  await writeText(fs, solPath, text);
  notify({ kind: 'success', title: `Removed ${n.name} from ${basename(solPath)}`, timeoutMs: 10000, actions: [{ label: 'Undo', run: () => void writeText(fs, solPath, original) }] });
}

/** Expand all already-loaded nodes plus up to `budget` more directories (breadth first, depth ≤ 6). */
export async function expandAll(budget = 150): Promise<void> {
  const ids = new Set<string>(useExplorer.getState().expanded);
  let frontier = [...explorerTree.roots];
  let left = budget;
  for (let depth = 0; depth < 6 && frontier.length && left > 0; depth++) {
    const next: ExpNode[] = [];
    for (const n of frontier) {
      if (n.children === undefined || n.kind === 'more') continue;
      if (!n.loaded && left-- > 0) await explorerTree.load(n);
      if (!n.loaded) continue;
      ids.add(n.id);
      next.push(...(n.children ?? []));
    }
    frontier = next;
  }
  useExplorer.getState().setExpandedProgrammatic(Array.from(ids));
}

export function expandChildren(n: ExpNode, expand: boolean): void {
  const ids = new Set(useExplorer.getState().expanded);
  const walk = (x: ExpNode): void => { if (expand) ids.add(x.id); else ids.delete(x.id); x.children?.forEach(walk); };
  walk(n);
  useExplorer.getState().setExpandedProgrammatic(Array.from(ids));
}

export async function locate(path: string | undefined): Promise<void> {
  if (!path) return;
  let { target, expand } = await explorerTree.reveal(path);
  if (!target) {
    // The path may be brand new (listings are stale): refresh loaded ancestors, deepest first, then retry.
    for (let d = dirname(path), i = 0; i < 12; d = dirname(d), i++) {
      await explorerTree.refreshDir(d);
      if (dirname(d) === d) break;
    }
    ({ target, expand } = await explorerTree.reveal(path));
  }
  if (!target && useExplorer.getState().view === 'solution') {
    // File outside every project: fall back to the File System view.
    useExplorer.getState().setView('files');
    explorerTree.rebuild();
    ({ target, expand } = await explorerTree.reveal(path));
  }
  if (!target) return;
  const ex = new Set([...useExplorer.getState().expanded, ...expand]);
  useExplorer.getState().setExpandedProgrammatic(Array.from(ex));
  useExplorer.getState().setSelected([target.id]);
  useExplorer.getState().requestReveal(target.id);
}

export const indexReady = (): boolean => fileIndex.ready;
export { retargetOpenTabs };
