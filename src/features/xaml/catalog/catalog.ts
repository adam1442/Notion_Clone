import { NS_BLEND, NS_MC, NS_PRESENTATION, NS_XAML, NS_XAML_2009, NS_XML } from './schema';
import type { CatalogFile, CatalogType, EventDef, PropDef } from './schema';

export interface MemberRef<T> {
  name: string;
  def: T;
  owner: CatalogType;
}

const stripAssembly = (uri: string): string => {
  const i = uri.indexOf(';');
  return i < 0 ? uri : uri.slice(0, i);
};

const WPF_ASSEMBLIES = /assembly\s*=\s*(PresentationFramework|PresentationCore|WindowsBase|System\.Windows[\w.]*)/i;

/** Runtime catalog: indexes types by namespace id + name and resolves inheritance lazily (with caches). */
export class Catalog {
  private readonly types = new Map<string, CatalogType>();
  private readonly byName = new Map<string, CatalogType[]>();
  private readonly enumMap = new Map<string, string[]>();
  private readonly staticMap = new Map<string, string[]>();
  private readonly directiveMap = new Map<string, Map<string, PropDef>>();
  private readonly suggestedXmlns = new Map<string, string>();
  private readonly extraNs = new Map<string, string>();
  protected propCache = new Map<string, Map<string, MemberRef<PropDef>>>();
  protected eventCache = new Map<string, Map<string, MemberRef<EventDef>>>();
  protected subCache = new Map<string, CatalogType[]>();
  version = 0;

  get typeCount(): number {
    return this.types.size;
  }

  add(file: CatalogFile): void {
    for (const t of file.types ?? []) {
      const key = `${t.ns}|${t.name}`;
      const prev = this.types.get(key);
      this.types.set(key, t);
      const list = this.byName.get(t.name);
      if (!list) this.byName.set(t.name, [t]);
      else {
        const i = prev ? list.indexOf(prev) : -1;
        if (i >= 0) list[i] = t;
        else list.push(t);
      }
      if (t.ns !== 'presentation' && t.ns !== 'xaml' && t.ns !== 'blend' && t.ns !== 'system') this.extraNs.set(stripAssembly(t.ns), t.ns);
    }
    for (const [k, v] of Object.entries(file.enums ?? {})) this.enumMap.set(k, v);
    for (const [k, v] of Object.entries(file.statics ?? {})) this.staticMap.set(k, v);
    for (const [ns, defs] of Object.entries(file.directives ?? {})) {
      const m = this.directiveMap.get(ns) ?? new Map<string, PropDef>();
      for (const [k, d] of Object.entries(defs)) m.set(k, d);
      this.directiveMap.set(ns, m);
    }
    for (const [p, u] of Object.entries(file.xmlns ?? {})) this.suggestedXmlns.set(p, u);
    this.propCache = new Map();
    this.eventCache = new Map();
    this.subCache = new Map();
    this.version++;
  }

  /**
   * ADDITIVE merge used for reflected catalogs: types that already exist keep their hand-written docs/values/kinds and only
   * gain the members, events, base and content property they were missing; unknown types and enums are added.
   * Returns the number of types added or extended.
   */
  merge(file: CatalogFile): number {
    let touched = 0;
    const fresh: CatalogType[] = [];
    for (const t of file.types ?? []) {
      const prev = this.types.get(`${t.ns}|${t.name}`);
      if (!prev) {
        fresh.push(t);
        touched++;
        continue;
      }
      let changed = false;
      for (const [n, d] of Object.entries(t.props ?? {})) {
        prev.props ??= {};
        if (!(n in prev.props)) {
          prev.props[n] = d;
          changed = true;
        }
      }
      for (const [n, d] of Object.entries(t.events ?? {})) {
        prev.events ??= {};
        if (!(n in prev.events)) {
          prev.events[n] = d;
          changed = true;
        }
      }
      if (!prev.base && t.base) { prev.base = t.base; changed = true; }
      if (!prev.contentProperty && t.contentProperty) { prev.contentProperty = t.contentProperty; prev.contentKind ??= t.contentKind; changed = true; }
      if (prev.kind === 'other' && t.kind !== 'other') { prev.kind = t.kind; changed = true; }
      if (changed) touched++;
    }
    const enums: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(file.enums ?? {})) if (!this.enumMap.has(k)) enums[k] = v;
    this.add({ name: file.name, xmlns: file.xmlns, types: fresh, enums });
    return touched;
  }

  /** Maps an xmlns URI to a catalog namespace id (`presentation`, `xaml`, `blend`, `system`, `mc`, `xml` or an extra catalog's key). */
  nsIdForUri(uri: string | undefined): string | null {
    if (!uri) return null;
    if (uri === NS_PRESENTATION) return 'presentation';
    if (uri === NS_XAML || uri === NS_XAML_2009) return 'xaml';
    if (uri === NS_BLEND) return 'blend';
    if (uri === NS_MC) return 'mc';
    if (uri === NS_XML) return 'xml';
    if (uri.startsWith('clr-namespace:')) {
      const ns = stripAssembly(uri).slice('clr-namespace:'.length).trim();
      if (ns === 'System' && (!uri.includes('assembly=') || /assembly\s*=\s*(mscorlib|System\.Runtime|System\.Private\.CoreLib|netstandard)/i.test(uri))) return 'system';
      if (/^System\.Windows(\.|$)/.test(ns) && (!uri.includes('assembly=') || WPF_ASSEMBLIES.test(uri))) return 'presentation';
    }
    const extra = this.extraNs.get(stripAssembly(uri)) ?? this.extraNs.get(uri);
    if (extra) return extra;
    return null;
  }

  getType(nsId: string, name: string): CatalogType | undefined {
    return this.types.get(`${nsId}|${name}`);
  }

  /** Simple-name lookup used for property types and bases (presentation first, then any namespace). */
  findType(name: string): CatalogType | undefined {
    return this.types.get(`presentation|${name}`) ?? this.types.get(`system|${name}`) ?? this.byName.get(name)?.[0];
  }

  typesIn(nsId: string): CatalogType[] {
    const out: CatalogType[] = [];
    for (const t of this.types.values()) if (t.ns === nsId) out.push(t);
    return out;
  }

  allTypes(): IterableIterator<CatalogType> {
    return this.types.values();
  }

  extraNamespaces(): string[] {
    return Array.from(new Set(this.extraNs.values()));
  }

  suggestedPrefixes(): [string, string][] {
    return Array.from(this.suggestedXmlns.entries());
  }

  /** Type followed by its ancestors. `complete` is false when a declared base is missing from the catalog. */
  chain(t: CatalogType): { types: CatalogType[]; complete: boolean } {
    const types: CatalogType[] = [];
    const seen = new Set<CatalogType>();
    let cur: CatalogType | undefined = t;
    let complete = true;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      types.push(cur);
      if (!cur.base) break;
      const next: CatalogType | undefined = this.getType(cur.ns, cur.base) ?? this.findType(cur.base);
      if (!next) {
        complete = false;
        break;
      }
      cur = next;
    }
    return { types, complete };
  }

  isSubtype(t: CatalogType, baseName: string): boolean {
    return this.chain(t).types.some((x) => x.name === baseName);
  }

  isSubtypeName(name: string, baseName: string): boolean {
    if (name === baseName) return true;
    const t = this.findType(name);
    return t ? this.isSubtype(t, baseName) : false;
  }

  /** Concrete (non-abstract, non-extension) element types that derive from `baseName`. */
  subtypesOf(baseName: string): CatalogType[] {
    const hit = this.subCache.get(baseName);
    if (hit) return hit;
    const out: CatalogType[] = [];
    for (const t of this.types.values()) if (!t.isAbstract && this.isSubtype(t, baseName)) out.push(t);
    this.subCache.set(baseName, out);
    return out;
  }

  props(t: CatalogType): Map<string, MemberRef<PropDef>> {
    const key = `${t.ns}|${t.name}`;
    const hit = this.propCache.get(key);
    if (hit) return hit;
    const map = new Map<string, MemberRef<PropDef>>();
    const { types } = this.chain(t);
    for (let i = types.length - 1; i >= 0; i--) {
      const owner = types[i];
      for (const [name, def] of Object.entries(owner.props ?? {})) if (!def.attached) map.set(name, { name, def, owner });
    }
    this.propCache.set(key, map);
    return map;
  }

  events(t: CatalogType): Map<string, MemberRef<EventDef>> {
    const key = `${t.ns}|${t.name}`;
    const hit = this.eventCache.get(key);
    if (hit) return hit;
    const map = new Map<string, MemberRef<EventDef>>();
    const { types } = this.chain(t);
    for (let i = types.length - 1; i >= 0; i--) for (const [name, def] of Object.entries(types[i].events ?? {})) map.set(name, { name, def, owner: types[i] });
    this.eventCache.set(key, map);
    return map;
  }

  /** Attached properties declared by a type (or its bases) — `Grid.Row` lives on Grid. */
  attachedOf(t: CatalogType): MemberRef<PropDef>[] {
    const out: MemberRef<PropDef>[] = [];
    for (const owner of this.chain(t).types) for (const [name, def] of Object.entries(owner.props ?? {})) if (def.attached) out.push({ name, def, owner });
    return out;
  }

  /** Every attached property in the catalog as `Owner.Name` (used for attribute completion). */
  allAttached(): MemberRef<PropDef>[] {
    const out: MemberRef<PropDef>[] = [];
    for (const t of this.types.values()) for (const [name, def] of Object.entries(t.props ?? {})) if (def.attached) out.push({ name, def, owner: t });
    return out;
  }

  attachedProp(ownerName: string, prop: string, nsId = 'presentation'): MemberRef<PropDef> | undefined {
    const owner = this.getType(nsId, ownerName) ?? this.findType(ownerName);
    const def = owner?.props?.[prop];
    return owner && def?.attached ? { name: prop, def, owner } : undefined;
  }

  enumMembers(name: string): string[] | undefined {
    return this.enumMap.get(name.replace(/\?$/, ''));
  }

  enumNames(): string[] {
    return Array.from(this.enumMap.keys());
  }

  statics(typeName: string): string[] | undefined {
    return this.staticMap.get(typeName);
  }

  staticTypeNames(): string[] {
    return Array.from(this.staticMap.keys());
  }

  directive(nsId: string, name: string): PropDef | undefined {
    return this.directiveMap.get(nsId)?.get(name);
  }

  directivesOf(nsId: string): [string, PropDef][] {
    return Array.from(this.directiveMap.get(nsId)?.entries() ?? []);
  }

  /** True when the type or any base is unknown (declared base missing) — schema warnings must be skipped. */
  hasUnknownBase(t: CatalogType): boolean {
    return !this.chain(t).complete;
  }

  /** Content-property definition of a type (searching bases), with the type that declares it. */
  contentOf(t: CatalogType): { name: string; def: PropDef | undefined; kind: CatalogType['contentKind'] } | null {
    for (const x of this.chain(t).types) {
      if (x.contentProperty) {
        const def = this.props(t).get(x.contentProperty)?.def;
        return { name: x.contentProperty, def, kind: x.contentKind ?? (def?.type.endsWith('[]') ? 'multiple' : 'single') };
      }
    }
    return null;
  }
}
