import { create } from 'zustand';
import { platform } from '@/app/services';
import { join, isUnder, basename, dirname, normalizeKey } from '@/platform/path';
import { exists, readText, writeText } from '@/platform/fsUtils';
import { notify } from '@/state/notifications.store';
import { KINDS, kindInfo, kindOfName, type ScratchKind } from './kinds';

/** Scratch files live in `<data>/scratches` (outside every repository). Metadata (last run) is kept in the KeyValueStore. */
export interface ScratchItem { path: string; name: string; kind: ScratchKind; mtimeMs: number; lastRun?: { at: number; code: number | null; ms: number; strategy: string } }

let root: string | null = null;
export const scratchRootSync = (): string | null => root;
export async function scratchRoot(): Promise<string> {
  if (!root) { root = join((await platform().system.info()).appDataDir, 'scratches'); await platform().fs.mkdir(root, true); }
  return root;
}
export const isScratchPath = (p: string): boolean => !!root && isUnder(root, p);

interface State { items: ScratchItem[]; loaded: boolean }
export const useScratches = create<State>(() => ({ items: [], loaded: false }));

type Meta = Record<string, ScratchItem['lastRun']>;
let meta: Meta = {};
const META_KEY = 'scratch.meta';

export async function refreshScratches(): Promise<void> {
  const dir = await scratchRoot();
  meta = (await platform().store.get<Meta>(META_KEY).catch(() => undefined)) ?? meta;
  const list = await platform().fs.readDir(dir).catch(() => []);
  const items = list.filter((e) => e.kind === 'file').map((e): ScratchItem => ({ path: e.path, name: e.name, kind: kindOfName(e.name), mtimeMs: e.mtimeMs, lastRun: meta[normalizeKey(e.path)] }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  useScratches.setState({ items, loaded: true });
}

export async function recordRun(path: string, run: NonNullable<ScratchItem['lastRun']>): Promise<void> {
  meta[normalizeKey(path)] = run;
  await platform().store.set(META_KEY, meta).catch(() => undefined);
  void refreshScratches();
}

async function uniqueName(dir: string, base: string, ext: string): Promise<string> {
  for (let i = 0; i < 1000; i++) { const n = `${base}${i ? `_${i}` : ''}.${ext}`; if (!(await exists(platform().fs, join(dir, n)))) return n; }
  return `${base}_${Date.now()}.${ext}`;
}

export async function createScratch(kind: ScratchKind, name?: string): Promise<string> {
  const dir = await scratchRoot();
  const k = kindInfo(kind);
  const file = name ? (name.includes('.') ? name : `${name}.${k.ext}`) : await uniqueName(dir, kind === 'program' || kind === 'class' ? 'scratch' : 'scratch', k.ext);
  const path = join(dir, file);
  if (!(await exists(platform().fs, path))) await writeText(platform().fs, path, k.template);
  await refreshScratches();
  return path;
}

export async function renameScratch(path: string, newName: string): Promise<string | null> {
  const to = join(dirname(path), newName);
  if (await exists(platform().fs, to)) { notify({ kind: 'warning', title: 'A scratch with that name exists' }); return null; }
  await platform().fs.rename(path, to);
  const { EditorService } = await import('@/features/editor/service/EditorService');
  EditorService.renameFile(path, to);
  await refreshScratches();
  return to;
}

export async function deleteScratch(path: string): Promise<void> {
  await platform().fs.remove(path, { toTrash: false });
  delete meta[normalizeKey(path)];
  await refreshScratches();
}

/** Copies into a project folder: C# classes get the project's namespace (same algorithm as New Item); other kinds are copied verbatim. */
export async function promoteScratch(path: string, targetDir: string): Promise<string> {
  const fs = platform().fs;
  let text = await readText(fs, path);
  let name = basename(path);
  if (/\.cs$/i.test(name)) {
    const { namespaceForDir } = await import('@/features/project/namespace');
    const { useProjects } = await import('@/features/project/projectStore');
    const f = targetDir.replace(/\\/g, '/').toLowerCase() + '/';
    let best: { path: string; rootNamespace: string } | undefined; let len = -1;
    for (const m of Object.values(useProjects.getState().models)) {
      const d = m.path.replace(/\\/g, '/').replace(/\/[^/]*$/, '/').toLowerCase();
      if (f.startsWith(d) && d.length > len) { best = m; len = d.length; }
    }
    if (best) {
      const ns = namespaceForDir({ projectDir: dirname(best.path), rootNamespace: best.rootNamespace, targetDir });
      if (/^\s*namespace\s+[\w.]+/m.test(text)) text = text.replace(/^(\s*namespace\s+)[\w.]+/m, `$1${ns}`);
      else if (kindOfName(name) !== 'program' || /\bclass\s+\w+/.test(text)) text = text.replace(/^((?:\s*(?:using\s[^;]+;|\/\/[^\n]*|#[^\n]*)\s*\n)*)/, `$1\nnamespace ${ns};\n\n`);
    }
    name = name.replace(/^scratch(_\d+)?(?=\.)/i, 'Class1');
  }
  let dest = join(targetDir, name);
  for (let i = 2; await exists(fs, dest); i++) dest = join(targetDir, name.replace(/(\.[^.]+)$/, `${i}$1`));
  await writeText(fs, dest, text);
  return dest;
}

export const SCRATCH_KINDS = KINDS;
