import { platformReady } from '@/app/services';
import { projectService } from '@/features/project/projectService';
import { useProjects } from '@/features/project/projectStore';
import { basename, dirname, extname, isUnder, join, relative } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import type { CleanupRequest, CleanupScope } from './types';

const EXTS = ['.cs', '.xaml'];
const SKIP = new Set(['bin', 'obj', '.git', 'node_modules', '.vs']);
const CAP = 5000;
const isProj = (p: string): boolean => /\.(cs|vb|fs)proj$/i.test(p);
const isSln = (p: string): boolean => /\.(sln|slnx)$/i.test(p);

async function walk(dir: string, out: string[]): Promise<void> {
  if (out.length >= CAP) return;
  const fs = (await platformReady).fs;
  for (const e of await fs.readDir(dir).catch(() => [])) {
    if (e.kind === 'dir') { if (!SKIP.has(e.name.toLowerCase())) await walk(e.path, out); }
    else if (e.kind === 'file' && EXTS.includes(extname(e.name).toLowerCase()) && !/\.(g|g\.i|designer)\.cs$/i.test(e.name)) out.push(e.path);
  }
}

export interface ScopePlan {
  scope: CleanupScope;
  anchor: string;
  files: string[];
  /** Project / solution for `dotnet format`, or a folder (folderMode, whitespace only). */
  target: string | null;
  folderMode: boolean;
  cwd: string;
  /** Relative include list (empty = whole project / solution). */
  include: string[];
  notes: string[];
}

export const solutionPath = (): string | null => {
  const e = useWorkspace.getState().entryFile ?? useProjects.getState().descriptor?.entryPath;
  return e && (isSln(e) || isProj(e)) ? e : null;
};

/** Which scopes make sense for an anchor path (file, folder, project file or solution file). */
export async function availableScopes(anchor: string): Promise<CleanupScope[]> {
  const st = await (await platformReady).fs.stat(anchor).catch(() => null);
  const out: CleanupScope[] = [];
  if (st?.kind === 'file' && !isProj(anchor) && !isSln(anchor)) out.push('file');
  if (st?.kind === 'dir' || (st?.kind === 'file' && !isSln(anchor))) out.push('folder');
  if (isProj(anchor) || projectService.getProjectForFile(anchor)) out.push('project');
  if (solutionPath()) out.push('solution');
  return out;
}

export async function planScope(req: CleanupRequest): Promise<ScopePlan> {
  const fs = (await platformReady).fs;
  const notes: string[] = [];
  const files: string[] = [];
  const anchor = req.path;
  let target: string | null = null;
  let include: string[] = [];
  let cwd = dirname(anchor);
  const ownerOf = (p: string): string | null => (isProj(p) ? p : (projectService.getProjectForFile(p) ?? projectService.getProjectForFile(join(p, 'x.cs')))?.path ?? null);
  const st = await fs.stat(anchor).catch(() => null);
  const anchorDir = st?.kind === 'dir' ? anchor : dirname(anchor);

  if (req.scope === 'file') {
    files.push(anchor);
    target = ownerOf(anchor);
    include = [anchor];
  } else if (req.scope === 'folder') {
    await walk(anchorDir, files);
    target = ownerOf(join(anchorDir, 'x.cs')) ?? ownerOf(anchor);
    include = [anchorDir];
  } else if (req.scope === 'project') {
    target = ownerOf(anchor);
    if (target) await walk(dirname(target), files);
    else notes.push('No project found for this path.');
  } else {
    target = solutionPath();
    const refs = useProjects.getState().refs;
    for (const r of refs) if (r.path) await walk(dirname(r.path), files);
    if (!target) notes.push('The workspace has no solution / project file.');
  }
  if (files.length >= CAP) notes.push(`Only the first ${CAP} files are processed by the text steps.`);
  let folderMode = false;
  if (target) {
    cwd = dirname(target);
    include = include.map((p) => (isUnder(cwd, p, true) ? relative(cwd, p) || '.' : p));
  } else if (req.scope === 'file' || req.scope === 'folder') {
    folderMode = true;
    cwd = anchorDir;
    target = '.';
    include = req.scope === 'file' ? [basename(anchor)] : [];
    notes.push('No project owns this path: only “dotnet format whitespace --folder” is possible (style / analyzers are skipped).');
  }
  return { scope: req.scope, anchor, files: Array.from(new Set(files)), target, folderMode, cwd, include, notes };
}
