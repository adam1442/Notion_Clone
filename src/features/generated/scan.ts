import { platform } from '@/app/services';
import { dirname, isUnder, join, normalize, relative } from '@/platform/path';
import type { DirEntry } from '@/platform/types';
import { getSetting } from '@/features/settings/api';
import { modelByPath } from '@/features/project/pickProject';
import { classifyGenerated, GENERATED_GROUPS, type GeneratedGroup } from './patterns';

export interface GeneratedFile { path: string; name: string; rel: string; group: GeneratedGroup; mtimeMs: number; size: number }
export interface GeneratedScan { files: GeneratedFile[]; truncated: boolean; roots: string[] }

const SKIP_DIRS = new Set(['ref', 'refint', 'tempPE', 'staticwebassets', 'rjsmrazor', 'rjsmcshtml', 'rzc']);
const MAX_DEPTH = 9;

/** Directories searched for generated output: `<project>/obj` and an explicit CompilerGeneratedFilesOutputPath. */
export function generatedRoots(projectPath: string): { dir: string; forced?: GeneratedGroup }[] {
  const base = dirname(projectPath);
  const roots: { dir: string; forced?: GeneratedGroup }[] = [{ dir: join(base, 'obj') }];
  const custom = modelByPath(projectPath)?.properties.CompilerGeneratedFilesOutputPath?.trim();
  if (custom && !custom.includes('$(')) {
    const abs = /^[A-Za-z]:[\\/]/.test(custom) ? normalize(custom) : normalize(join(base, custom.replace(/\\/g, '/')));
    if (!roots.some((r) => isUnder(r.dir, abs, true))) roots.push({ dir: abs, forced: 'Source generators' });
  }
  return roots;
}

/** Bounded breadth-first walk of the generated-output folders (never touches `bin`, never reads file contents). */
export async function scanGenerated(projectPath: string): Promise<GeneratedScan> {
  const fs = platform().fs;
  const max = Math.max(50, getSetting<number>('generated.maxFiles') || 1500);
  const out: GeneratedFile[] = [];
  const roots = generatedRoots(projectPath);
  let truncated = false;
  for (const root of roots) {
    const queue: { dir: string; depth: number }[] = [{ dir: root.dir, depth: 0 }];
    while (queue.length && !truncated) {
      const { dir, depth } = queue.shift() as { dir: string; depth: number };
      let entries: DirEntry[] = [];
      try { entries = await fs.readDir(dir); } catch { continue; }
      for (const e of entries) {
        if (e.kind === 'dir') {
          if (depth < MAX_DEPTH && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) queue.push({ dir: e.path, depth: depth + 1 });
          continue;
        }
        const group = classifyGenerated(e.path, root.forced);
        if (!group) continue;
        if (out.length >= max) { truncated = true; break; }
        out.push({ path: e.path, name: e.name, rel: relative(root.dir, e.path), group, mtimeMs: e.mtimeMs, size: e.size });
      }
    }
  }
  const rank = (g: GeneratedGroup): number => GENERATED_GROUPS.indexOf(g);
  out.sort((a, b) => rank(a.group) - rank(b.group) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { files: out, truncated, roots: roots.map((r) => r.dir) };
}
