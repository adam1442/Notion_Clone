import { dirname, join, normalize } from '@/platform/path';
import { ancestorsOf, elementAt, findAttribute, resolveNamespace } from '../../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../../parser/types';
import { nameOf, parseTypeRef, xAttr } from '../xutil';
import { previewOf } from './preview';

export const fkey = (p: string): string => normalize(p).replace(/\\/g, '/').toLowerCase();

export interface ResEntry {
  /** Unique within a dictionary: the key, or `type:Name` for implicit styles/templates. */
  id: string;
  key: string;
  implicit: boolean;
  typeName: string;
  typePrefix: string;
  typeUri: string | undefined;
  targetType: string;
  dataType: string;
  preview: string;
  file: string;
  keyStart: number;
  keyEnd: number;
  elStart: number;
  elEnd: number;
}

export interface MergedRef {
  source: string;
  range: Range;
  inline?: ResEntry[];
}

export interface ResDict {
  ownerStart: number;
  ownerEnd: number;
  ownerName: string;
  ownerIsRoot: boolean;
  entries: ResEntry[];
  merged: MergedRef[];
  containerStart: number;
  containerEnd: number;
}

export interface ResFile {
  path: string;
  rootName: string;
  isDictionary: boolean;
  xClass: string;
  dicts: ResDict[];
  dictsByOwner: Map<number, ResDict[]>;
}

export interface SourceEnv {
  /** First = the owning project. `assembly` is matched against `pack://…/Assembly;component/…`. */
  roots: { root: string; assembly: string }[];
}

export type ResOrigin = 'local' | 'merged' | 'application';

export interface ResVisible {
  entry: ResEntry;
  origin: ResOrigin;
  shadowed: ResEntry[];
}

export interface VisibleResult {
  map: Map<string, ResVisible>;
  /** Defined later in the same file than the usage (a `StaticResource` forward reference). */
  forward: Map<string, ResEntry>;
  /** Some merged dictionary could not be resolved (runtime merge, external assembly): absence proves nothing. */
  incomplete: boolean;
  /** Keys defined by more than one dictionary at the same level. */
  dupes: Map<string, ResEntry[]>;
}

function toEntry(doc: XamlDocument, el: XamlElement, path: string): ResEntry | null {
  if (el.isPropertyElement) return null;
  const local = el.name.local;
  if (local === 'ResourceDictionary') return null;
  const keyAttr = xAttr(el, 'Key');
  let key = keyAttr?.value ?? '';
  let implicit = false;
  const tt = findAttribute(el, 'TargetType')?.value ?? '';
  const dt = findAttribute(el, 'DataType')?.value ?? '';
  let range: Range = keyAttr ? keyAttr.valueRange : el.name.localRange;
  if (key.startsWith('{')) {
    const r = parseTypeRef(key);
    key = r ? r.name : '';
    implicit = !!r;
  }
  if (!key) {
    const src = local === 'Style' ? tt : local === 'DataTemplate' || local === 'HierarchicalDataTemplate' ? dt : '';
    const r = src ? parseTypeRef(src) : undefined;
    if (r) {
      key = r.name;
      implicit = true;
      range = el.name.localRange;
    }
  }
  if (!key) return null;
  const tr = tt ? parseTypeRef(tt) : undefined;
  const dr = dt ? parseTypeRef(dt) : undefined;
  return {
    id: implicit ? `type:${local === 'Style' ? 'S' : 'T'}:${key}` : key, key, implicit, typeName: local, typePrefix: el.name.prefix, typeUri: resolveNamespace(el, el.name.prefix),
    targetType: tr ? tr.name : '', dataType: dr ? dr.name : '', preview: previewOf(doc, el), file: path, keyStart: range.start, keyEnd: range.end, elStart: el.range.start, elEnd: el.range.end,
  };
}

function buildDict(doc: XamlDocument, path: string, owner: XamlElement, container: XamlElement): ResDict {
  const entries: ResEntry[] = [];
  const merged: MergedRef[] = [];
  const src = container.name.local === 'ResourceDictionary' ? findAttribute(container, 'Source') : undefined;
  if (src) merged.push({ source: src.value, range: src.valueRange });
  for (const c of container.children) {
    if (c.isPropertyElement) {
      if (c.propName !== 'MergedDictionaries') continue;
      for (const m of c.children) {
        const s = findAttribute(m, 'Source');
        if (s) merged.push({ source: s.value, range: s.valueRange });
        else {
          const inline = m.children.map((x) => toEntry(doc, x, path)).filter((x): x is ResEntry => !!x);
          merged.push({ source: '', range: m.range, inline });
        }
      }
      continue;
    }
    const e = toEntry(doc, c, path);
    if (e) entries.push(e);
  }
  return {
    ownerStart: owner.range.start, ownerEnd: owner.range.end, ownerName: owner.name.local, ownerIsRoot: !owner.parent, entries, merged,
    containerStart: container.range.start, containerEnd: container.range.end,
  };
}

/** Collects every resource dictionary of a document (root dictionary + every `X.Resources` property element). */
export function scanResources(doc: XamlDocument, path: string): ResFile {
  const root = doc.root;
  const dicts: ResDict[] = [];
  const file: ResFile = { path, rootName: root?.name.local ?? '', isDictionary: root?.name.local === 'ResourceDictionary', xClass: root ? xAttr(root, 'Class')?.value ?? '' : '', dicts, dictsByOwner: new Map() };
  if (!root) return file;
  if (file.isDictionary) dicts.push(buildDict(doc, path, root, root));
  for (const el of doc.elements) {
    if (!el.isPropertyElement || el.propName !== 'Resources' || !el.parent) continue;
    const inner = el.children.length === 1 && el.children[0].name.local === 'ResourceDictionary' && !el.children[0].isPropertyElement ? el.children[0] : el;
    dicts.push(buildDict(doc, path, el.parent, inner));
  }
  for (const d of dicts) {
    const l = file.dictsByOwner.get(d.ownerStart);
    if (l) l.push(d);
    else file.dictsByOwner.set(d.ownerStart, [d]);
  }
  return file;
}

export class ResourceIndex {
  private readonly files = new Map<string, ResFile>();
  private readonly liveCache = new WeakMap<XamlDocument, ResFile>();
  version = 0;

  setFile(path: string, doc: XamlDocument): void {
    this.files.set(fkey(path), scanResources(doc, path));
    this.version++;
  }

  removeFile(path: string): void {
    if (this.files.delete(fkey(path))) this.version++;
  }

  clear(): void {
    this.files.clear();
    this.version++;
  }

  getFile(path: string): ResFile | undefined {
    return this.files.get(fkey(path));
  }

  allFiles(): IterableIterator<ResFile> {
    return this.files.values();
  }

  appFile(): ResFile | undefined {
    for (const f of this.files.values()) if (f.rootName === 'Application') return f;
    return undefined;
  }

  /** Dictionary files: candidates for the “project-wide” fallback. */
  projectWide(): ResEntry[] {
    const out: ResEntry[] = [];
    for (const f of this.files.values()) if (f.isDictionary) for (const d of f.dicts) if (d.ownerIsRoot) out.push(...d.entries);
    return out;
  }

  /** Candidate absolute paths for a `Source=` value (relative, `/rooted`, `pack://application:,,,/…`, `…;component/…`). */
  sourceCandidates(source: string, fromPath: string, env: SourceEnv): { paths: string[]; external: boolean } {
    let s = source.trim().replace(/\\/g, '/');
    const pack = /^pack:\/\/application:,,,(\/.*)$/i.exec(s);
    if (pack) s = pack[1];
    const comp = /^\/?([^;/]+)(?:;[^/;]*)*;component\/(.*)$/i.exec(s);
    if (comp) {
      const roots = env.roots.filter((r) => r.assembly.toLowerCase() === comp[1].toLowerCase());
      return { paths: roots.map((r) => join(r.root, comp[2])), external: roots.length === 0 };
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return { paths: [], external: true };
    if (s.startsWith('/')) return { paths: env.roots.map((r) => join(r.root, s.slice(1))), external: false };
    return { paths: [join(dirname(fromPath), s)], external: false };
  }

  resolveSource(source: string, fromPath: string, env: SourceEnv): { file?: ResFile; path?: string; external: boolean } {
    const c = this.sourceCandidates(source, fromPath, env);
    for (const p of c.paths) {
      const f = this.files.get(fkey(p));
      if (f) return { file: f, path: f.path, external: false };
    }
    return { path: c.paths[0], external: c.external };
  }

  scanLive(path: string, doc: XamlDocument): ResFile {
    let f = this.liveCache.get(doc);
    if (!f) {
      f = scanResources(doc, path);
      this.liveCache.set(doc, f);
    }
    return f;
  }

  /**
   * Resources visible at `offset` of the live document, nearest scope first (element `Resources` → ancestors → root → App.xaml).
   * `mode: 'static'` applies WPF's load-order rule: entries of the live file that start after the usage are forward references.
   */
  visibleAt(path: string, doc: XamlDocument, offset: number, mode: 'static' | 'dynamic', env: SourceEnv): VisibleResult {
    const res: VisibleResult = { map: new Map(), forward: new Map(), incomplete: false, dupes: new Map() };
    const live = this.scanLive(path, doc);
    const liveKey = fkey(path);
    const visited = new Set<string>();

    const put = (e: ResEntry, origin: ResOrigin): void => {
      const hit = res.map.get(e.id);
      if (hit) {
        if (hit.entry !== e) hit.shadowed.push(e);
      } else res.map.set(e.id, { entry: e, origin, shadowed: [] });
    };

    const addDict = (d: ResDict, origin: ResOrigin, filePath: string): void => {
      const same = fkey(filePath) === liveKey;
      const level = new Map<string, ResEntry>();
      for (const e of d.entries) {
        if (mode === 'static' && same && e.elEnd > offset) {
          if (!res.forward.has(e.id)) res.forward.set(e.id, e);
          continue;
        }
        put(e, origin);
      }
      for (let i = d.merged.length - 1; i >= 0; i--) {
        const m = d.merged[i];
        const entries: ResEntry[] = [];
        if (m.inline) entries.push(...m.inline);
        else {
          const r = this.resolveSource(m.source, filePath, env);
          if (!r.file) {
            res.incomplete = true;
            continue;
          }
          const k = fkey(r.file.path);
          if (visited.has(`${fkey(filePath)}>${k}`) || k === fkey(filePath)) continue;
          visited.add(`${fkey(filePath)}>${k}`);
          for (const sub of r.file.dicts) {
            if (!sub.ownerIsRoot) continue;
            for (const e of sub.entries) {
              const prev = level.get(e.id);
              if (prev && prev.file !== e.file) res.dupes.set(e.id, [prev, e]);
              level.set(e.id, e);
            }
            addDict(sub, 'merged', r.file.path);
          }
          continue;
        }
        for (const e of entries) {
          const prev = level.get(e.id);
          if (prev && prev.file !== e.file) res.dupes.set(e.id, [prev, e]);
          level.set(e.id, e);
          put(e, 'merged');
        }
      }
    };

    const el = elementAt(doc, offset);
    const chain = el ? [el, ...ancestorsOf(el)] : [];
    for (const a of chain) for (const d of live.dictsByOwner.get(a.range.start) ?? []) addDict(d, 'local', path);
    const app = this.appFile();
    if (app && fkey(app.path) !== liveKey) for (const d of app.dicts) if (d.ownerIsRoot) addDict(d, 'application', app.path);
    return res;
  }

  /** All entries (live document + every project file) matching a key, for navigation/references. */
  findEntries(id: string): ResEntry[] {
    const out: ResEntry[] = [];
    for (const f of this.files.values()) for (const d of f.dicts) for (const e of d.entries) if (e.id === id || e.key === id) out.push(e);
    return out;
  }

  nameOfElement(el: XamlElement): string | undefined {
    return nameOf(el);
  }
}
