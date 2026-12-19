import { fileIndex } from '@/features/project/fileIndex';
import { readFileTextSafe } from '@/features/project/msbuildxml/io';
import { globToRegexSource } from '@/features/editor/io/editorconfig';
import { dirname, join, relative } from '@/platform/path';
import { parseEc } from './ecModel';

export interface Origin { file: string; glob: string; line: number; value: string }

const toRe = (glob: string): { re: RegExp; slash: boolean } => {
  const g = glob.replace(/^\//, '');
  const slash = g.includes('/');
  try { return { re: new RegExp(`^${globToRegexSource(g)}$`, 'i'), slash }; } catch { return { re: /$^/, slash }; }
};

/** Does the section glob of an .editorconfig located in `configDir` match `filePath`? */
export function globMatches(glob: string, configDir: string, filePath: string): boolean {
  const { re, slash } = toRe(glob);
  const d = configDir.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const f = filePath.replace(/\\/g, '/');
  const rel = f.toLowerCase().startsWith(`${d}/`) ? f.slice(d.length + 1) : f;
  return re.test(slash ? rel : rel.slice(rel.lastIndexOf('/') + 1));
}

/** Effective value + origin of every key for `filePath` (nearest file wins, stops at `root = true`). */
export async function effectiveFor(filePath: string): Promise<Map<string, Origin>> {
  const chain: { dir: string; text: string }[] = [];
  let dir = dirname(filePath);
  for (let i = 0; i < 64; i++) {
    const file = join(dir, '.editorconfig');
    const text = await readFileTextSafe(file);
    if (text !== null) {
      chain.push({ dir, text });
      if (parseEc(text).root?.value) break;
    }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const out = new Map<string, Origin>();
  for (const { dir: d, text } of chain.reverse()) {
    const doc = parseEc(text);
    for (const s of doc.sections) {
      if (!globMatches(s.glob, d, filePath)) continue;
      for (const e of s.entries) out.set(e.lkey, { file: join(d, '.editorconfig'), glob: s.glob, line: e.line + 1, value: e.value });
    }
  }
  return out;
}

/** Number of indexed workspace files matched by `glob` (chunked so the UI thread is never blocked > ~10 ms). */
export async function countMatches(glob: string, configDir: string, signal: { cancelled: boolean }): Promise<number | null> {
  const files = fileIndex.files();
  if (!files.length) return null;
  const root = fileIndex.absolute('');
  const rel = relative(root, configDir).replace(/\\/g, '/').replace(/^\.$/, '');
  if (rel.startsWith('..')) return null;
  const prefix = rel ? `${rel.toLowerCase()}/` : '';
  const { re, slash } = toRe(glob);
  let n = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i].replace(/\\/g, '/');
    if (prefix && !f.toLowerCase().startsWith(prefix)) continue;
    const r = prefix ? f.slice(prefix.length) : f;
    if (re.test(slash ? r : r.slice(r.lastIndexOf('/') + 1))) n++;
    if (i % 8000 === 7999) {
      await new Promise<void>((res) => setTimeout(res, 0));
      if (signal.cancelled) return null;
    }
  }
  return n;
}
