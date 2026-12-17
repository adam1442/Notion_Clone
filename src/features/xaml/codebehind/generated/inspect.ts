import { platform } from '@/app/services';
import { readText } from '@/platform/fsUtils';
import { dirname, join, normalizeKey } from '@/platform/path';
import type { DirEntry } from '@/platform/types';
import type { WpfProject } from '../../project/core/project';
import type { WpfRuntime } from '../../project/runtime/service';
import { extractFor } from '../nameMap';

export interface GenFile {
  path: string;
  kind: 'g.cs' | 'g.i.cs';
  mtimeMs: number;
  size: number;
}
export type XamlGenState = 'missing' | 'stale' | 'missing-names' | 'ok';
export interface XamlGenStatus {
  xaml: string;
  xamlMtime: number;
  className: string;
  names: string[];
  state: XamlGenState;
  gen?: GenFile;
  missingNames: string[];
}
export interface GeneratedInspection {
  projectPath: string;
  at: number;
  csprojMtime: number;
  assets: { path: string; exists: boolean; mtimeMs: number; state: 'missing' | 'stale' | 'ok' };
  files: GenFile[];
  xamls: XamlGenStatus[];
  /** Every x:Class XAML has generated code containing all its names. */
  namesOk: boolean;
  /** Regeneration is needed (missing files / missing names). Mere mtime staleness is reported but does not trigger on open. */
  needs: boolean;
  /** Fully ok: names present and not stale. */
  ok: boolean;
}

const verified = new Map<string, number>();
/** Remembers that the generated code of `xaml` was checked (names present) against this XAML mtime — a rewrite-free markup compile keeps old mtimes. */
export const markVerified = (xaml: string, mtimeMs: number): void => void verified.set(normalizeKey(xaml), mtimeMs);

const fwd = (p: string): string => p.replace(/\\/g, '/');
const GEN = /\.g(\.i)?\.cs$/i;
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function collect(root: string): Promise<GenFile[]> {
  const fs = platform().fs;
  const out: GenFile[] = [];
  let budget = 3000;
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 6 || budget <= 0) return;
    let entries: DirEntry[];
    try {
      entries = await fs.readDir(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      if (--budget <= 0) return;
      if (e.kind === 'dir') {
        if (!/^(ref|refint|staticwebassets|Microsoft\.|\.)/i.test(e.name)) await walk(e.path, depth + 1);
      } else if (GEN.test(e.name) && !/_wpftmp/i.test(e.path)) out.push({ path: e.path, kind: /\.g\.i\.cs$/i.test(e.name) ? 'g.i.cs' : 'g.cs', mtimeMs: e.mtimeMs, size: e.size });
    }
  };
  await walk(join(root, 'obj'), 0);
  return out;
}

const relFrom = (root: string, p: string): string => {
  const a = fwd(root).replace(/\/$/, '').toLowerCase();
  const b = fwd(p);
  return b.toLowerCase().startsWith(`${a}/`) ? b.slice(a.length + 1) : b;
};

/** Generated markup-compiler outputs vs. the project's XAML files. Reads only the (small) generated files that are needed. */
export async function inspectGenerated(rt: WpfRuntime, p: WpfProject): Promise<GeneratedInspection> {
  const fs = platform().fs;
  const root = p.info.root;
  const [csproj, assetsStat, files] = await Promise.all([fs.stat(p.info.path), fs.stat(join(root, 'obj', 'project.assets.json')), collect(root)]);
  const csprojMtime = csproj?.mtimeMs ?? 0;
  const assets = {
    path: join(root, 'obj', 'project.assets.json'), exists: !!assetsStat, mtimeMs: assetsStat?.mtimeMs ?? 0,
    state: (!assetsStat ? 'missing' : assetsStat.mtimeMs + 1000 < csprojMtime ? 'stale' : 'ok') as 'missing' | 'stale' | 'ok',
  };
  const xamls: XamlGenStatus[] = [];
  for (const x of p.xamlPaths()) {
    if (!/\.xaml$/i.test(x) || /(^|[\\/])(bin|obj)[\\/]/i.test(x)) continue;
    const ex = extractFor(rt, p, x);
    if (!ex?.className) continue;
    const st = await fs.stat(x);
    const rel = relFrom(root, x);
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
    const base = rel.slice(rel.lastIndexOf('/') + 1).replace(/\.xaml$/i, '');
    const matches = files.filter((f) => {
      const r = fwd(f.path).toLowerCase();
      const tail = `/${dir}${base}.g${f.kind === 'g.i.cs' ? '.i' : ''}.cs`.toLowerCase();
      if (!r.endsWith(tail)) return false;
      return dir !== '' || relFrom(join(root, 'obj'), f.path).split('/').length <= 4;
    });
    matches.sort((a, b) => (a.kind === b.kind ? b.mtimeMs - a.mtimeMs : a.kind === 'g.i.cs' ? -1 : 1));
    const gen = matches[0];
    const names = ex.names.map((n) => n.name);
    let missingNames = names;
    if (gen) {
      const texts = await Promise.all(matches.slice(0, 2).map((m) => readText(fs, m.path).catch(() => '')));
      const joined = texts.join('\n');
      missingNames = names.filter((n) => !new RegExp(`\\s${escapeRe(n)}\\s*;`).test(joined));
    }
    const xamlMtime = st?.mtimeMs ?? 0;
    const fresh = !!gen && (gen.mtimeMs + 1000 >= xamlMtime || (verified.get(normalizeKey(x)) ?? -1) >= xamlMtime);
    const state: XamlGenState = !gen ? 'missing' : missingNames.length ? 'missing-names' : fresh ? 'ok' : 'stale';
    xamls.push({ xaml: x, xamlMtime, className: ex.className, names, state, gen, missingNames });
  }
  const namesOk = xamls.every((x) => !!x.gen && x.missingNames.length === 0);
  return {
    projectPath: p.info.path, at: Date.now(), csprojMtime, assets, files, xamls, namesOk,
    needs: xamls.some((x) => x.state === 'missing' || x.state === 'missing-names'),
    ok: xamls.length > 0 && xamls.every((x) => x.state === 'ok'),
  };
}

export { dirname };
