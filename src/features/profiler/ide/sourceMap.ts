import { fileKey, normalizePath, segmentsOf } from './pathKey';

/**
 * Source Resolution Service: maps what the host reports (`{file,line}` from the PDB, or only `{type,member}`) to a file of the
 * open workspace. Pure matching functions + a cached `SourceResolver` whose I/O is injected (so it is testable without an IDE).
 * Order: exact path -> the file exists as reported -> generated file -> SourceLink / deterministic-build path -> longest common
 * path suffix (moved / renamed folders, another drive) -> by type name -> language-server symbol -> text search.
 */
export type ResolveHow = 'exact' | 'disk' | 'generated' | 'sourcelink' | 'suffix' | 'basename' | 'type' | 'lsp' | 'text';
export interface Resolved { path: string; line: number | null; how: ResolveHow; ambiguous: boolean }
export interface SourceTarget { file?: string | null; line?: number | null; type?: string | null; member?: string | null }

export interface FileIndex { keys: Map<string, string>; byBase: Map<string, string[]>; count: number }

export function buildIndex(files: readonly string[]): FileIndex {
  const keys = new Map<string, string>();
  const byBase = new Map<string, string[]>();
  for (const f of files) {
    const n = normalizePath(f);
    keys.set(n.toLowerCase(), n);
    const base = n.slice(n.lastIndexOf('/') + 1).toLowerCase();
    const list = byBase.get(base);
    if (list) list.push(n); else byBase.set(base, [n]);
  }
  return { keys, byBase, count: keys.size };
}

const GENERATED_SUFFIX = /\.(g|g\.i|designer|generated)\.(cs|vb|fs)$|\.AssemblyInfo\.cs$|\.AssemblyAttributes\.cs$|\.GlobalUsings\.g\.cs$/i;
export const isGeneratedPath = (p: string): boolean => /(^|\/)obj\//i.test(normalizePath(p)) || GENERATED_SUFFIX.test(p);

/** `MainWindow.g.cs` / `MainWindow.g.i.cs` -> the files a user would edit instead. */
export function generatedSources(p: string): string[] {
  const base = normalizePath(p).split('/').pop() ?? '';
  const m = /^(.*)\.(?:g|g\.i)\.(cs|vb)$/i.exec(base);
  if (!m) return [];
  return [`${m[1]}.xaml.${m[2]}`, `${m[1]}.xaml`, `${m[1]}.${m[2]}`, `${m[1]}.razor`, `${m[1]}.cshtml`];
}

/** Deterministic builds report `/_/src/File.cs` (or `C:/_/src/…`, `/_1/…`) and SourceLink reports URLs: both become a relative path. */
export function stripSourceLink(p: string): string | null {
  const n = normalizePath(p);
  const det = /^(?:[A-Z]:)?\/_\d*\/(.+)$/.exec(n);
  if (det) return det[1];
  const url = /^https?:\/{1,2}([^/]+)\/(.+)$/i.exec(p.replace(/\\/g, '/'));
  if (url) {
    const parts = url[2].split('/');
    return (/githubusercontent\.com$/i.test(url[1]) ? parts.slice(3) : /github\.com$/i.test(url[1]) ? parts.slice(4) : parts.slice(1)).join('/');
  }
  return null;
}

const commonTail = (a: string[], b: string[]): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n].toLowerCase() === b[b.length - 1 - n].toLowerCase()) n++;
  return n;
}

/** Candidate with the longest common trailing path; ties are `ambiguous` and resolved to the shallowest, then alphabetical. */
function bestBySuffix(hostPath: string, candidates: readonly string[]): { path: string; ambiguous: boolean; score: number } | null {
  if (candidates.length === 0) return null;
  const want = segmentsOf(hostPath);
  let best: string[] = [];
  let bestScore = -1;
  for (const c of candidates) {
    const s = commonTail(want, segmentsOf(c));
    if (s > bestScore) { bestScore = s; best = [c]; } else if (s === bestScore) best.push(c);
  }
  best.sort((x, y) => segmentsOf(x).length - segmentsOf(y).length || x.localeCompare(y));
  return { path: best[0], ambiguous: best.length > 1, score: bestScore };
}

/** Pure path matching against an index (no I/O). */
export function matchPath(hostPath: string, index: FileIndex): Omit<Resolved, 'line'> | null {
  const n = normalizePath(hostPath);
  const exact = index.keys.get(n.toLowerCase());
  if (exact) return { path: exact, how: 'exact', ambiguous: false };
  const base = n.slice(n.lastIndexOf('/') + 1).toLowerCase();
  if (isGeneratedPath(n)) {
    const dir = n.replace(/\/obj\/.*$/i, '');
    // Candidates are tried in priority order (code-behind before the XAML itself).
    for (const g of generatedSources(n)) {
      const hit = bestBySuffix(`${dir}/${base}`, index.byBase.get(g.toLowerCase()) ?? []);
      if (hit) return { path: hit.path, how: 'generated', ambiguous: hit.ambiguous };
    }
    if (/(^|\/)obj\//i.test(n)) return null; // a generated file with no user-editable counterpart: never guess
  }
  const rel = stripSourceLink(hostPath);
  if (rel) {
    const hit = bestBySuffix(rel, index.byBase.get(rel.split('/').pop()!.toLowerCase()) ?? []);
    if (hit && hit.score >= Math.min(2, segmentsOf(rel).length)) return { path: hit.path, how: 'sourcelink', ambiguous: hit.ambiguous };
  }
  const same = index.byBase.get(base);
  if (same) {
    const hit = bestBySuffix(n, same);
    if (hit) return { path: hit.path, how: hit.score >= 2 ? 'suffix' : 'basename', ambiguous: hit.ambiguous };
  }
  return null;
}

/** `MyApp.Reports.Builder`1+Inner` -> `Inner`. */
export function shortTypeName(type: string): string {
  const last = type.split(/[.+/]/).filter(Boolean).pop() ?? type;
  return last.replace(/`\d+/g, '').replace(/<.*$/, '');
}

/** A readable member name for text search: `Load (async)` -> `Load`, `get_Name` -> `Name`, `.ctor` -> the type name. */
export function memberToken(member: string, type?: string | null): string {
  let m = member.replace(/\s*\(.*\)\s*$/, '').replace(/^.*[›.]\s*/, '').replace(/<[^>]*>/g, '').trim();
  if (/^\.?c?ctor$/.test(m) || m === '.ctor' || m === '.cctor') return type ? shortTypeName(type) : m;
  m = m.replace(/^(get|set|add|remove)_/, '');
  return m;
}

export interface ResolverDeps {
  /** Workspace source files (bounded). */
  listFiles(): Promise<string[]>;
  exists(path: string): Promise<boolean>;
  readText?(path: string): Promise<string | null>;
  workspaceSymbols?(query: string): Promise<{ path: string; line: number; name: string; container?: string }[]>;
}

const CACHE_MAX = 2000;

export class SourceResolver {
  private index: Promise<FileIndex> | null = null;
  private readonly cache = new Map<string, Resolved | null>();
  constructor(private readonly deps: ResolverDeps) {}

  /** Call when files were added / removed / renamed. */
  clear(): void { this.index = null; this.cache.clear(); }

  private idx(): Promise<FileIndex> {
    return (this.index ??= this.deps.listFiles().then(buildIndex, () => buildIndex([])));
  }

  async resolve(t: SourceTarget): Promise<Resolved | null> {
    const key = `${t.file ? fileKey(t.file) : ''}|${t.line ?? ''}|${t.type ?? ''}|${t.member ?? ''}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const r = await this.compute(t);
    if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(key, r);
    return r;
  }

  private async compute(t: SourceTarget): Promise<Resolved | null> {
    const line = t.line && t.line > 0 ? t.line : null;
    if (t.file) {
      const idx = await this.idx();
      const exact = idx.keys.get(fileKey(t.file));
      if (exact) return { path: exact, line, how: 'exact', ambiguous: false };
      if (!isGeneratedPath(t.file) && await this.deps.exists(normalizePath(t.file)).catch(() => false)) return { path: normalizePath(t.file), line, how: 'disk', ambiguous: false };
      const m = matchPath(t.file, idx);
      if (m) return { ...m, line: m.how === 'generated' ? null : line };
    }
    if (t.type) return this.byType(t);
    return null;
  }

  private async byType(t: SourceTarget): Promise<Resolved | null> {
    const type = shortTypeName(t.type!);
    const token = t.member ? memberToken(t.member, t.type) : null;
    const idx = await this.idx();
    const cands = ['.cs', '.vb', '.fs', '.xaml.cs'].flatMap((e) => idx.byBase.get(`${type}${e}`.toLowerCase()) ?? []);
    const declRe = new RegExp(`\\b(?:class|struct|record|interface|enum|Class|Module|Structure)\\s+${type}\\b`);
    for (const c of cands) {
      const text = await this.deps.readText?.(c).catch(() => null);
      if (text == null) { if (!this.deps.readText) return { path: c, line: null, how: 'type', ambiguous: cands.length > 1 }; continue; }
      if (!declRe.test(text)) continue;
      return { path: c, line: token ? lineOfMember(text, token) : lineOfType(text, declRe), how: 'type', ambiguous: cands.length > 1 };
    }
    if (this.deps.workspaceSymbols) {
      const syms = await this.deps.workspaceSymbols(token ?? type).catch(() => []);
      const hit = syms.find((s) => s.name === (token ?? type) && (!token || !s.container || s.container.endsWith(type))) ?? syms.find((s) => s.name === (token ?? type));
      if (hit) return { path: normalizePath(hit.path), line: hit.line, how: 'lsp', ambiguous: false };
    }
    if (this.deps.readText) {
      for (const f of idx.keys.values()) {
        if (!/\.(cs|vb|fs)$/i.test(f)) continue;
        const text = await this.deps.readText(f).catch(() => null);
        if (text && declRe.test(text)) return { path: f, line: token ? lineOfMember(text, token) : lineOfType(text, declRe), how: 'text', ambiguous: false };
      }
    }
    return null;
  }
}

function lineOfType(text: string, re: RegExp): number | null {
  const m = re.exec(text);
  return m ? text.slice(0, m.index).split('\n').length : null;
}

/** First declaration-looking line `Name(` / `Name {` / `Name =>` (not a call: the line must not start with `.`/`=`/`return`). */
export function lineOfMember(text: string, token: string): number | null {
  const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^\\s*(?:\\[[^\\]]*\\]\\s*)*(?:(?:public|private|protected|internal|static|async|override|virtual|sealed|abstract|unsafe|extern|new|partial|readonly)\\s+)*[\\w<>\\[\\],.?\\s]*\\b${esc}\\s*(?:\\(|<|\\{|=>)`);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(return|new|await|var|throw|if|while|for|foreach|using)\b|^\s*[.=]/.test(l) || l.includes(`.${token}(`)) continue;
    if (re.test(l) && !/;\s*$/.test(l.replace(/=>.*$/, ''))) return i + 1;
  }
  return null;
}

const SKIP = new Set(['bin', 'obj', '.git', 'node_modules', '.vs', '.idea', 'packages', '.nuget']);
const SRC_EXT = /\.(cs|vb|fs|xaml|razor|cshtml)$/i;

/** Bounded breadth-first listing of source files (never the whole disk: 20 000 entries / depth 12). */
export async function listSourceFiles(root: string, readDir: (p: string) => Promise<{ name: string; path: string; kind: string }[]>, limit = 20000): Promise<string[]> {
  const out: string[] = [];
  let level = [root];
  for (let depth = 0; depth < 12 && level.length && out.length < limit; depth++) {
    const next: string[] = [];
    for (const dir of level) {
      const entries = await readDir(dir).catch(() => []);
      for (const e of entries) {
        if (e.kind === 'dir' || e.kind === 'directory') { if (!SKIP.has(e.name.toLowerCase())) next.push(e.path); } else if (SRC_EXT.test(e.name)) out.push(e.path);
      }
      if (out.length >= limit) break;
    }
    level = next;
  }
  return out;
}
