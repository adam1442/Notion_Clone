/** Opening logic: .sln/.slnx/.slnf → solution; project file → project-only workspace; directory → discovery; else folder mode. */
import { platformReady } from '@/app/services';
import { debounce } from '@/core/async';
import { basename, dirname, extname, join } from '@/platform/path';
import type { DirEntry } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { chooseDialog } from './dialogs';
import { fileIndex } from './fileIndex';
import { cancelProjectLoading, loadProjectsInBackground, modelFor, reloadProject, useProjects } from './projectStore';
import { isProjectFile, projectService } from './projectService';
import { forgetLastWorkspace, loadSession, readLastWorkspace, rememberLastWorkspace } from './session';
import { PROJECT_EXTS, SOLUTION_EXTS, type ProjectRef, type WorkspaceDescriptor } from './types';
import { workspaceWatcher } from './workspaceWatcher';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'bin', 'obj', '.vs', '.idea']);
const RUNNABLE = new Set(['console', 'web', 'wpf', 'winforms', 'worker', 'maui', 'blazor']);
const isSolutionFile = (p: string): boolean => (SOLUTION_EXTS as readonly string[]).includes(extname(p).toLowerCase());
const stem = (p: string): string => basename(p, extname(p));

export interface OpenOptions { asFolder?: boolean }

async function discover(dir: string): Promise<{ sln: string[]; proj: string[] }> {
  const fs = (await platformReady).fs;
  let entries: DirEntry[] = [];
  try { entries = await fs.readDir(dir); } catch { /* unreadable */ }
  const files = entries.filter((e) => e.kind === 'file');
  const byName = (a: DirEntry, b: DirEntry): number => a.name.localeCompare(b.name);
  return {
    sln: files.filter((e) => ['.sln', '.slnx'].includes(extname(e.name).toLowerCase())).sort(byName).map((e) => e.path),
    proj: files.filter((e) => isProjectFile(e.name)).sort(byName).map((e) => e.path),
  };
}

/** Resolves any path to a descriptor (may ask the user). `null` = cancelled. */
export async function resolveWorkspace(path: string, opts: OpenOptions = {}): Promise<WorkspaceDescriptor | null> {
  const fs = (await platformReady).fs;
  const st = await fs.stat(path);
  if (!st) throw new Error(`Path not found: ${path}`);
  if (st.kind !== 'dir') {
    const ext = extname(path).toLowerCase();
    if ((SOLUTION_EXTS as readonly string[]).includes(ext)) return { kind: 'solution', rootDir: dirname(path), entryPath: path, name: stem(path) };
    if ((PROJECT_EXTS as readonly string[]).includes(ext)) return { kind: 'project', rootDir: dirname(path), entryPath: path, name: stem(path) };
    return { kind: 'folder', rootDir: dirname(path), name: basename(dirname(path)) };
  }
  const folder: WorkspaceDescriptor = { kind: 'folder', rootDir: path, name: basename(path) || path };
  if (opts.asFolder) return folder;

  let { sln, proj } = await discover(path);
  if (sln.length === 0 && proj.length === 0) {
    // One level deeper (src/*): `src` first, bounded.
    let children: DirEntry[] = [];
    try { children = (await fs.readDir(path)).filter((e) => e.kind === 'dir' && !SKIP_DIRS.has(e.name)); } catch { /* ignore */ }
    children.sort((a, b) => (a.name === 'src' ? -1 : b.name === 'src' ? 1 : a.name.localeCompare(b.name)));
    for (const c of children.slice(0, 40)) {
      const found = await discover(c.path);
      sln = sln.concat(found.sln);
      proj = proj.concat(found.proj);
      if (sln.length + proj.length >= 12) break;
    }
  }
  const candidates = sln.length ? sln : proj;
  if (candidates.length === 0) return folder;
  let entry = candidates[0];
  if (candidates.length > 1) {
    const choice = await chooseDialog({
      title: 'Open Project',
      message: `“${folder.name}” contains several ${sln.length ? 'solutions' : 'projects'}. Choose what to open:`,
      options: candidates.map((c) => ({ id: c, label: basename(c), detail: dirname(c) === path ? undefined : dirname(c).slice(path.length + 1) })),
      extraLabel: 'Open as Folder',
    });
    if (!choice) return null;
    if (choice === '__folder__') return folder;
    entry = choice;
  }
  return { kind: isSolutionFile(entry) ? 'solution' : 'project', rootDir: path, entryPath: entry, name: stem(entry) };
}

let unwatchModels: (() => void) | null = null;

function pickDefaultStartup(): void {
  const s = useProjects.getState();
  if (s.startupProject && s.refs.some((r) => r.path === s.startupProject)) return;
  const runnable = s.refs.find((r) => {
    const m = modelFor(r.path);
    return m && RUNNABLE.has(m.kind);
  });
  s.setStartup(runnable?.path ?? (s.refs.length === 1 ? s.refs[0].path : undefined));
}

export async function activateWorkspace(d: WorkspaceDescriptor): Promise<void> {
  // Workspace Trust: decide before anything is loaded (menu, drag & drop, CLI arguments and session restore all arrive here).
  await (await import('@/features/trust/trustFlow')).resolveTrustForOpen(d.rootDir);
  teardown();
  useWorkspace.setState({ root: d.rootDir, entryFile: d.entryPath, kind: d.kind, name: d.name });
  const session = await loadSession(d.rootDir);
  let refs: ProjectRef[] = [];
  let solution;
  let solutionError: string | undefined;
  if (d.kind === 'solution' && d.entryPath) {
    try {
      solution = await projectService.loadSolution(d.entryPath);
      refs = solution.projects;
    } catch (e) {
      solutionError = e instanceof Error ? e.message : String(e);
    }
  } else if (d.kind === 'project' && d.entryPath) refs = [{ id: d.entryPath, name: d.name, path: d.entryPath }];
  useProjects.getState().setWorkspace({ descriptor: d, solution, solutionError, refs });
  useProjects.getState().setStartup(refs.find((r) => r.path === session.startupProject)?.path);
  useProjects.getState().setUnloaded(session.unloaded);

  if (d.kind === 'project') {
    await reloadProject(d.entryPath as string);
    pickDefaultStartup();
  } else void loadProjectsInBackground(refs).then(pickDefaultStartup);

  await workspaceWatcher.start(d.rootDir);
  const reloadModels = debounce(() => {
    projectService.clear();
    const s = useProjects.getState();
    const known = Object.values(s.models).map((m) => m.path);
    void Promise.all(known.map((p) => projectService.loadProject(p, true))).then((ms) => useProjects.getState().setModels(ms));
  }, 300);
  unwatchModels = workspaceWatcher.subscribe((batch) => {
    const relevant = batch.some((c) => /\.(csproj|fsproj|vbproj|props|targets)$/i.test(c.path) || /(^|\/)(global\.json|launchSettings\.json|\.editorconfig)$/i.test(c.path));
    if (relevant) reloadModels();
    if (d.entryPath && d.kind === 'solution' && batch.some((c) => c.path === d.entryPath)) void activateWorkspaceSoft(d);
  });
  void fileIndex.start(d.rootDir);
  void rememberLastWorkspace(d.entryPath ?? d.rootDir);
}

/** Re-reads the solution file only (tree state is kept by the explorer). */
async function activateWorkspaceSoft(d: WorkspaceDescriptor): Promise<void> {
  if (!d.entryPath) return;
  try {
    const solution = await projectService.loadSolution(d.entryPath);
    const st = useProjects.getState();
    st.setWorkspace({ descriptor: d, solution, refs: solution.projects });
    st.setModels(Object.values(st.models));
    void loadProjectsInBackground(solution.projects);
  } catch (e) {
    notify({ kind: 'warning', title: `Cannot reload ${basename(d.entryPath)}`, message: e instanceof Error ? e.message : String(e) });
  }
}

function teardown(): void {
  cancelProjectLoading();
  unwatchModels?.();
  unwatchModels = null;
  workspaceWatcher.stop();
  fileIndex.stop();
  projectService.clear();
}

export function onWorkspaceClosed(): void {
  teardown();
  useProjects.getState().reset();
  void forgetLastWorkspace();
}

/** The one entry point: used by menus, drag & drop, command-line args and session restore. */
export async function openWorkspace(path: string, opts: OpenOptions = {}): Promise<boolean> {
  try {
    const d = await resolveWorkspace(path, opts);
    if (!d) return false;
    await activateWorkspace(d);
    return true;
  } catch (e) {
    notify({ kind: 'error', title: 'Cannot open workspace', message: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/** Command-line arguments (Tauri passes them through agent 9): first non-flag argument wins. */
export async function openFromArgs(args: readonly string[]): Promise<boolean> {
  const first = args.find((a) => a && !a.startsWith('-'));
  return first ? openWorkspace(first.replaceAll('\\', '/')) : false;
}

/** Dropped files/folders: desktop hosts expose `File.path`; browsers cannot, so we say so. */
export function installDropHandler(): () => void {
  const over = (e: DragEvent): void => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  };
  const drop = (e: DragEvent): void => {
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();
    const p = (files[0] as File & { path?: string }).path;
    if (p) void openWorkspace(p.replaceAll('\\', '/'));
    else notify({ kind: 'info', title: 'Drop to open', message: 'The browser does not expose file paths. Use File ▸ Open, or the desktop app.' });
  };
  window.addEventListener('dragover', over);
  window.addEventListener('drop', drop);
  return () => {
    window.removeEventListener('dragover', over);
    window.removeEventListener('drop', drop);
  };
}

export async function restoreLastWorkspace(): Promise<void> {
  if (useWorkspace.getState().kind !== 'none') return;
  const last = await readLastWorkspace();
  if (!last) return;
  const st = await (await platformReady).fs.stat(last);
  if (st) await openWorkspace(last);
  else void forgetLastWorkspace();
}

export { join };
