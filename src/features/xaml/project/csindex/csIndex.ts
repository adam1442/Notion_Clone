import { parseCs } from './parser';
import type { CsFileInfo, CsMember, CsType, TypeInfo } from './types';

/** `System.Collections.Generic.List<int>?` → `List`. */
export function receiverSimpleName(text: string): string {
  const noGen = text.replace(/<.*$/, '').replace(/[?\s]+$/, '');
  const i = noGen.lastIndexOf('.');
  return i >= 0 ? noGen.slice(i + 1) : noGen;
}

const GENERATED = /\.g(?:\.i)?\.cs$/i;
const defaultKey = (p: string): string => p.replace(/\\/g, '/').toLowerCase();

export interface CsIndexStats {
  files: number;
  types: number;
  members: number;
  namespaces: number;
}

/**
 * Incremental per-project declaration index. `setFile` re-parses one file; partial types are re-merged lazily and only for the
 * names a changed file declared (old or new), so a keystroke in a view model touches a handful of types, not the project.
 */
export class CsIndex {
  private readonly files = new Map<string, CsFileInfo>();
  private readonly parts = new Map<string, CsType[]>();
  private readonly merged = new Map<string, TypeInfo>();
  private readonly byName = new Map<string, Set<string>>();
  private readonly byNs = new Map<string, Set<string>>();
  private readonly nsCount = new Map<string, number>();
  private readonly globals = new Map<string, number>();
  private readonly dirty = new Set<string>();
  /** `global using Alias = Target;` (the same alias may be declared by several projects of a solution). */
  private readonly aliases = new Map<string, string[]>();
  version = 0;

  constructor(private readonly keyOf: (p: string) => string = defaultKey) {}

  /** Returns false when the stamp (mtime or model version) and size are unchanged. */
  setFile(path: string, text: string, stamp: string): boolean {
    const key = this.keyOf(path);
    const old = this.files.get(key);
    if (old && old.stamp === stamp && old.size === text.length) return false;
    const info = parseCs(path, text, stamp);
    if (old) this.drop(old);
    this.files.set(key, info);
    for (const t of info.types) {
      const list = this.parts.get(t.fullName);
      if (list) list.push(t);
      else this.parts.set(t.fullName, [t]);
      this.dirty.add(t.fullName);
      this.count(this.nsCount, t.ns, 1);
    }
    for (const u of info.usings) {
      if (!u.isGlobal || u.isStatic) continue;
      if (u.alias) this.aliases.set(u.alias, [...(this.aliases.get(u.alias) ?? []), u.ns]);
      else this.count(this.globals, u.ns, 1);
    }
    this.version++;
    return true;
  }

  removeFile(path: string): void {
    const key = this.keyOf(path);
    const old = this.files.get(key);
    if (!old) return;
    this.drop(old);
    this.files.delete(key);
    this.version++;
  }

  clear(): void {
    this.files.clear();
    this.parts.clear();
    this.merged.clear();
    this.byName.clear();
    this.byNs.clear();
    this.nsCount.clear();
    this.globals.clear();
    this.aliases.clear();
    this.dirty.clear();
    this.version++;
  }

  private count(m: Map<string, number>, k: string, d: number): void {
    const n = (m.get(k) ?? 0) + d;
    if (n <= 0) m.delete(k);
    else m.set(k, n);
  }

  private drop(info: CsFileInfo): void {
    for (const t of info.types) {
      const list = this.parts.get(t.fullName);
      if (list) {
        const next = list.filter((p) => p !== t);
        if (next.length) this.parts.set(t.fullName, next);
        else this.parts.delete(t.fullName);
      }
      this.dirty.add(t.fullName);
      this.count(this.nsCount, t.ns, -1);
    }
    for (const u of info.usings) {
      if (!u.isGlobal || u.isStatic) continue;
      if (!u.alias) {
        this.count(this.globals, u.ns, -1);
        continue;
      }
      const list = this.aliases.get(u.alias) ?? [];
      const i = list.indexOf(u.ns);
      if (i >= 0) list.splice(i, 1);
      if (!list.length) this.aliases.delete(u.alias);
    }
  }

  private flush(): void {
    if (!this.dirty.size) return;
    for (const full of this.dirty) {
      const old = this.merged.get(full);
      if (old) {
        this.byName.get(old.name)?.delete(full);
        this.byNs.get(old.ns)?.delete(full);
        this.merged.delete(full);
      }
      const parts = this.parts.get(full);
      if (!parts?.length) continue;
      const m = merge(full, parts);
      this.merged.set(full, m);
      let s = this.byName.get(m.name);
      if (!s) this.byName.set(m.name, (s = new Set()));
      s.add(full);
      let n = this.byNs.get(m.ns);
      if (!n) this.byNs.set(m.ns, (n = new Set()));
      n.add(full);
    }
    this.dirty.clear();
  }

  hasFile(path: string): boolean {
    return this.files.has(this.keyOf(path));
  }

  fileInfo(path: string): CsFileInfo | undefined {
    return this.files.get(this.keyOf(path));
  }

  allFiles(): IterableIterator<CsFileInfo> {
    return this.files.values();
  }

  getType(fullName: string): TypeInfo | undefined {
    this.flush();
    return this.merged.get(fullName);
  }

  typesByName(simple: string): TypeInfo[] {
    this.flush();
    const s = this.byName.get(simple);
    return s ? Array.from(s, (f) => this.merged.get(f) as TypeInfo) : [];
  }

  typesIn(ns: string): TypeInfo[] {
    this.flush();
    const s = this.byNs.get(ns);
    return s ? Array.from(s, (f) => this.merged.get(f) as TypeInfo) : [];
  }

  allTypes(): IterableIterator<TypeInfo> {
    this.flush();
    return this.merged.values();
  }

  allNamespaces(): string[] {
    const out = new Set<string>();
    for (const f of this.files.values()) for (const n of f.namespaces) out.add(n);
    for (const k of this.nsCount.keys()) if (k) out.add(k);
    return Array.from(out).sort();
  }

  globalAlias(alias: string): string | undefined {
    return this.aliases.get(alias)?.[0];
  }

  globalUsings(): string[] {
    return Array.from(this.globals.keys());
  }

  private extCache: { v: number; map: Map<string, CsMember[]> } | null = null;

  /** C# 14 extension-block members whose receiver's simple name is `simple` (`IEnumerable<T>` → `IEnumerable`). */
  extensionMembersFor(simple: string): CsMember[] {
    if (!this.extCache || this.extCache.v !== this.version) {
      const map = new Map<string, CsMember[]>();
      for (const f of this.files.values()) {
        if (!f.extMembers) continue;
        for (const m of f.extMembers) {
          const k = receiverSimpleName(m.extensionOf ?? '');
          const l = map.get(k);
          if (l) l.push(m);
          else map.set(k, [m]);
        }
      }
      this.extCache = { v: this.version, map };
    }
    return this.extCache.map.get(simple) ?? [];
  }

  stats(): CsIndexStats {
    this.flush();
    let members = 0;
    for (const t of this.merged.values()) members += t.members.length;
    return { files: this.files.size, types: this.merged.size, members, namespaces: this.allNamespaces().length };
  }
}

function merge(fullName: string, parts: CsType[]): TypeInfo {
  const hand = parts.filter((p) => !GENERATED.test(p.file));
  const primary = hand.find((p) => p.bodyStart >= 0) ?? hand[0] ?? parts[0];
  const bases: string[] = [];
  const attrs: CsType['attrs'] = [];
  const members: CsType['members'] = [];
  for (const p of parts) {
    for (const b of p.bases) if (!bases.includes(b)) bases.push(b);
    attrs.push(...p.attrs);
    members.push(...p.members);
  }
  const generics = parts.find((p) => p.generics.length)?.generics ?? [];
  return {
    fullName, name: primary.name, ns: primary.ns, kind: primary.kind, generics, parts, members, bases, attrs,
    isPartial: parts.some((p) => p.isPartial), isAbstract: parts.some((p) => p.isAbstract), isStatic: parts.some((p) => p.isStatic),
    access: primary.access, doc: parts.find((p) => p.doc)?.doc ?? '', primary,
  };
}
