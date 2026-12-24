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

const assemblyOf = (uri: string): string | undefined => /;\s*assembly\s*=\s*([^;]*)/i.exec(uri)?.[1].trim().toLowerCase() || undefined;

/** Separates the ids of a CLR namespace id that stands for the same namespace of several assemblies. */
const ID_SEP = '\n';

/** Everything a layer can change (values are copied on write, so copying the maps is enough). */
interface Snapshot {
  types: Map<string, CatalogType>;
  byName: Map<string, CatalogType[]>;
  enums: Map<string, string[]>;
  statics: Map<string, string[]>;
  directives: Map<string, Map<string, PropDef>>;
  xmlns: Map<string, string>;
  ns: Map<string, string[]>;
}

const WPF_ASSEMBLIES = /assembly\s*=\s*(PresentationFramework|PresentationCore|WindowsBase|System\.Windows[\w.]*)/i;

/** Runtime catalog: indexes types by namespace id + name and resolves inheritance lazily (with caches). */
export class Catalog {
  private types = new Map<string, CatalogType>();
  private byName = new Map<string, CatalogType[]>();
  private enumMap = new Map<string, string[]>();
  private staticMap = new Map<string, string[]>();
  private directiveMap = new Map<string, Map<string, PropDef>>();
  private suggestedXmlns = new Map<string, string>();
  private extraNs = new Map<string, string[]>();
  private readonly layers = new Map<string, { file: CatalogFile; key?: string }>();
  /** The state without layers, while any layer is applied. */
  private below: Snapshot | null = null;
  protected propCache = new Map<string, Map<string, MemberRef<PropDef>>>();
  protected eventCache = new Map<string, Map<string, MemberRef<EventDef>>>();
  protected subCache = new Map<string, CatalogType[]>();
  version = 0;

  get typeCount(): number {
    return this.types.size;
  }

  /** Adds permanent data (built-in, user catalogs). Layers stay on top of it. */
  add(file: CatalogFile): void {
    this.underLayers(() => this.addNow(file));
  }

  layerKey(id: string): string | undefined {
    return this.layers.get(id)?.key;
  }

  /**
   * Replaces (or, with `undefined`, removes) a named ADDITIVE layer — reflected data. Whatever the previous content of the
   * layer added or extended is gone afterwards. An unchanged `key` is a no-op. Returns the number of types added or extended.
   */
  setLayer(id: string, file: CatalogFile | undefined, key?: string): number {
    const old = this.layers.get(id);
    if (!file && !old) return 0;
    if (file && key !== undefined && old?.key === key) return 0;
    this.peel();
    if (file) this.layers.set(id, { file, key });
    else this.layers.delete(id);
    const n = this.applyLayers().get(id) ?? 0;
    this.changed();
    return n;
  }

  private underLayers<T>(fn: () => T): T {
    if (!this.below) return fn();
    this.peel();
    const out = fn();
    this.applyLayers();
    return out;
  }

  private peel(): void {
    const s = this.below;
    if (!s) return;
    this.below = null;
    this.types = s.types;
    this.byName = s.byName;
    this.enumMap = s.enums;
    this.staticMap = s.statics;
    this.directiveMap = s.directives;
    this.suggestedXmlns = s.xmlns;
    this.extraNs = s.ns;
  }

  private applyLayers(): Map<string, number> {
    const touched = new Map<string, number>();
    if (!this.layers.size) return touched;
    this.below = {
      types: new Map(this.types),
      byName: new Map(this.byName),
      enums: new Map(this.enumMap),
      statics: new Map(this.staticMap),
      directives: new Map(this.directiveMap),
      xmlns: new Map(this.suggestedXmlns),
      ns: new Map(this.extraNs),
    };
    for (const [id, layer] of this.layers) touched.set(id, this.mergeNow(layer.file));
    return touched;
  }

  private changed(): void {
    this.propCache = new Map();
    this.eventCache = new Map();
    this.subCache = new Map();
    this.version++;
  }

  private replaceByName(t: CatalogType, prev: CatalogType | undefined): void {
    const list = this.byName.get(t.name) ?? [];
    this.byName.set(t.name, prev && list.includes(prev) ? list.map((x) => (x === prev ? t : x)) : [...list, t]);
  }

  private addNow(file: CatalogFile): void {
    for (const t of file.types ?? []) {
      const key = `${t.ns}|${t.name}`;
      const prev = this.types.get(key);
      this.types.set(key, t);
      this.replaceByName(t, prev);
      if (t.ns !== 'presentation' && t.ns !== 'xaml' && t.ns !== 'blend' && t.ns !== 'system') {
        const clr = stripAssembly(t.ns);
        const ids = this.extraNs.get(clr);
        if (!ids) this.extraNs.set(clr, [t.ns]);
        else if (!ids.includes(t.ns)) this.extraNs.set(clr, [...ids, t.ns]);
      }
    }
    for (const [k, v] of Object.entries(file.enums ?? {})) this.enumMap.set(k, v);
    for (const [k, v] of Object.entries(file.statics ?? {})) this.staticMap.set(k, v);
    for (const [ns, defs] of Object.entries(file.directives ?? {})) {
      const m = new Map<string, PropDef>(this.directiveMap.get(ns));
      for (const [k, d] of Object.entries(defs)) m.set(k, d);
      this.directiveMap.set(ns, m);
    }
    for (const [p, u] of Object.entries(file.xmlns ?? {})) this.suggestedXmlns.set(p, u);
    this.changed();
  }

  /**
   * ADDITIVE merge used for reflected catalogs: types that already exist keep their hand-written docs/values/kinds and only
   * gain the members, events, base and content property they were missing; unknown types and enums are added.
   * Returns the number of types added or extended.
   */
  merge(file: CatalogFile): number {
    return this.underLayers(() => this.mergeNow(file));
  }

  private mergeNow(file: CatalogFile): number {
    let touched = 0;
    const fresh: CatalogType[] = [];
    for (const t of file.types ?? []) {
      const key = `${t.ns}|${t.name}`;
      const prev = this.types.get(key);
      if (!prev) {
        fresh.push(t);
        touched++;
        continue;
      }
      const next: CatalogType = { ...prev };
      let changed = false;
      for (const [n, d] of Object.entries(t.props ?? {})) {
        if (next.props && n in next.props) continue;
        if (next.props === prev.props) next.props = { ...prev.props };
        (next.props ??= {})[n] = d;
        changed = true;
      }
      for (const [n, d] of Object.entries(t.events ?? {})) {
        if (next.events && n in next.events) continue;
        if (next.events === prev.events) next.events = { ...prev.events };
        (next.events ??= {})[n] = d;
        changed = true;
      }
      if (!next.base && t.base) { next.base = t.base; changed = true; }
      if (!next.contentProperty && t.contentProperty) { next.contentProperty = t.contentProperty; next.contentKind ??= t.contentKind; changed = true; }
      if (next.kind === 'other' && t.kind !== 'other') { next.kind = t.kind; changed = true; }
      if (!changed) continue;
      this.types.set(key, next);
      this.replaceByName(next, prev);
      touched++;
    }
    const enums: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(file.enums ?? {})) if (!this.enumMap.has(k)) enums[k] = v;
    this.addNow({ name: file.name, xmlns: file.xmlns, types: fresh, enums });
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
    const ids = this.extraNs.get(stripAssembly(uri));
    if (!ids) return null;
    if (ids.length === 1) return ids[0];
    const asm = assemblyOf(uri);
    const own = asm ? ids.filter((id) => (assemblyOf(id) ?? asm) === asm) : ids;
    return (own.length ? own : ids).join(ID_SEP);
  }

  /** The single namespace ids behind an id returned by `nsIdForUri`. */
  nsIdsFor(nsId: string): string[] {
    return nsId.split(ID_SEP);
  }

  getType(nsId: string, name: string): CatalogType | undefined {
    const hit = this.types.get(`${nsId}|${name}`);
    if (hit || !nsId.includes(ID_SEP)) return hit;
    for (const id of this.nsIdsFor(nsId)) {
      const t = this.types.get(`${id}|${name}`);
      if (t) return t;
    }
    return undefined;
  }

  /** Simple-name lookup used for property types and bases (presentation first, then any namespace). */
  findType(name: string): CatalogType | undefined {
    return this.types.get(`presentation|${name}`) ?? this.types.get(`system|${name}`) ?? this.byName.get(name)?.[0];
  }

  typesIn(nsId: string): CatalogType[] {
    const ids = new Set(this.nsIdsFor(nsId));
    const out: CatalogType[] = [];
    const seen = new Set<string>();
    for (const t of this.types.values()) {
      if (!ids.has(t.ns) || seen.has(t.name)) continue;
      seen.add(t.name);
      out.push(t);
    }
    return out;
  }

  allTypes(): IterableIterator<CatalogType> {
    return this.types.values();
  }

  extraNamespaces(): string[] {
    return Array.from(new Set(Array.from(this.extraNs.values()).flat()));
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
