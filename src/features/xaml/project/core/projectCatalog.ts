/**
 * The catalog as one WPF project sees it: the shared catalog (read only) plus the project's and its references' C# types,
 * adapted lazily. Project xmlns URIs map to namespace ids `cs:<CLR namespace>[|…]`. One instance per project + base catalog,
 * so project types never leak into the shared catalog or into another project. Caches follow `CsIndex.version`.
 */
import { Catalog, type MemberRef } from '../../catalog/catalog';
import type { CatalogType, PropDef } from '../../catalog/schema';
import { adaptType, isElementKind, type AdaptEnv, type BaseRef } from './typeAdapter';
import type { TypeInfo } from '../csindex/types';
import type { WpfProject } from './project';

const FRAMEWORK_IDS = new Set(['presentation', 'xaml', 'system', 'blend', 'mc', 'xml']);

export class ProjectCatalog extends Catalog {
  private stamp = '';
  private adapted = new Map<string, CatalogType>();
  private openTypes = new Set<CatalogType>();
  private projectEnums = new Map<string, { full: string; members: string[] }>();
  private enumKeys = new Map<string, string>();
  private readonly adaptEnv: AdaptEnv;

  constructor(readonly shared: Catalog, private readonly project: WpfProject) {
    super();
    this.adaptEnv = { q: project.q, base: shared, enumKey: (i) => this.enumKey(i), rootBase: (i) => this.rootBase(i) };
  }

  private sync(): void {
    const s = `${this.project.cs.version}|${this.project.rootsVersion}|${this.shared.version}`;
    if (s === this.stamp) return;
    this.stamp = s;
    this.adapted = new Map();
    this.openTypes = new Set();
    this.projectEnums = new Map();
    this.enumKeys = new Map();
    this.propCache = new Map();
    this.eventCache = new Map();
    this.subCache = new Map();
  }

  private rootBase(info: TypeInfo): BaseRef | undefined {
    const root = this.project.classRoot(info.fullName);
    if (!root) return undefined;
    const id = this.shared.nsIdForUri(root.uri);
    if (id === 'presentation') return this.shared.getType(id, root.name) ? `wpf:${root.name}` : `?${root.name}`;
    for (const ns of this.project.q.namespacesForUri(root.uri) ?? []) {
      const base = this.project.cs.getType(ns ? `${ns}.${root.name}` : root.name);
      if (base && base.fullName !== info.fullName) return `cs:${base.fullName}`;
    }
    const lib = id ? this.shared.getType(id, root.name) : undefined;
    return lib ? `cat:${lib.ns}|${lib.name}` : `?${root.name}`;
  }

  // ---- enums
  private enumKey(info: TypeInfo): string {
    const hit = this.enumKeys.get(info.fullName);
    if (hit) return hit;
    const members = info.members.filter((m) => m.kind === 'enumMember').map((m) => m.name);
    const shared = this.shared.enumMembers(info.name);
    let key = info.name;
    if (shared ? shared.join() !== members.join() : this.projectEnums.has(key)) key = info.fullName;
    if (!shared || key === info.fullName) this.projectEnums.set(key, { full: info.fullName, members });
    this.enumKeys.set(info.fullName, key);
    return key;
  }

  override enumMembers(name: string): string[] | undefined {
    this.sync();
    return this.projectEnums.get(name.replace(/\?$/, ''))?.members ?? this.shared.enumMembers(name);
  }

  // ---- namespaces and types
  override nsIdForUri(uri: string | undefined): string | null {
    const id = this.shared.nsIdForUri(uri);
    if (!uri || (id && FRAMEWORK_IDS.has(id))) return id;
    const nss = this.project.q.namespacesForUri(uri);
    return nss?.some((ns) => this.project.cs.typesIn(ns).length > 0) ? `cs:${nss.join('|')}` : id;
  }

  /** Reflected / user-catalog namespace ids holding the same CLR namespace (keyed by `clr-namespace:` or an XmlnsDefinition URI). */
  private sharedIds(ns: string): string[] {
    const uris = this.project.q.xmlnsUris().map((u) => u.uri).filter((u) => this.project.q.namespacesForUri(u)?.includes(ns));
    const ids = [`clr-namespace:${ns}`, ...uris].map((u) => this.shared.nsIdForUri(u));
    return ids.filter((id): id is string => !!id && !FRAMEWORK_IDS.has(id));
  }

  private reflected(ns: string, name: string): CatalogType | undefined {
    for (const id of this.sharedIds(ns)) {
      const t = this.shared.getType(id, name);
      if (t) return t;
    }
    return undefined;
  }

  private adapt(info: TypeInfo): CatalogType {
    this.sync();
    const hit = this.adapted.get(info.fullName);
    if (hit) return hit;
    const { type, open } = adaptType(this.adaptEnv, info);
    this.fillGaps(type, this.reflected(info.ns, info.name));
    this.adapted.set(info.fullName, type);
    if (open) this.openTypes.add(type);
    return type;
  }

  /** Source wins; reflected (possibly stale) data only supplies what the source does not tell. */
  private fillGaps(type: CatalogType, from: CatalogType | undefined): void {
    if (!from) return;
    const props: Record<string, PropDef> = { ...from.props };
    for (const [name, def] of Object.entries(type.props ?? {})) {
      const old = from.props?.[name];
      const sameValues = old && old.type === def.type && !def.kind && !def.enum;
      props[name] = { ...(sameValues ? { kind: old.kind, enum: old.enum, values: old.values } : {}), ...def, ...(!def.doc && old?.doc ? { doc: old.doc } : {}) };
    }
    type.props = props;
    type.events = { ...from.events, ...type.events };
    type.doc ??= from.doc;
    type.contentProperty ??= from.contentProperty;
    if ((!type.base || type.base.startsWith('?')) && from.base) {
      const base = this.shared.getType(from.ns, from.base) ?? this.shared.findType(from.base);
      if (base) {
        type.base = `cat:${base.ns}|${base.name}`;
        if (type.kind === 'other') type.kind = base.kind;
      }
    }
  }

  override getType(nsId: string, name: string): CatalogType | undefined {
    this.sync();
    if (!nsId.startsWith('cs:')) return this.shared.getType(nsId, name);
    const nss = nsId.slice(3).split('|');
    for (const ns of nss) {
      const info = this.project.cs.getType(ns ? `${ns}.${name}` : name);
      if (info && info.ns === ns && isElementKind(info) && !info.generics.length) return this.adapt(info);
    }
    for (const ns of nss) {
      const t = this.reflected(ns, name);
      if (t) return t;
    }
    return undefined;
  }

  override findType(name: string): CatalogType | undefined {
    this.sync();
    if (name.startsWith('wpf:')) return this.shared.getType('presentation', name.slice(4));
    if (name.startsWith('cat:')) {
      const bar = name.lastIndexOf('|');
      return this.shared.getType(name.slice(4, bar), name.slice(bar + 1));
    }
    if (name.startsWith('cs:')) {
      const info = this.project.cs.getType(name.slice(3));
      return info ? this.adapt(info) : undefined;
    }
    if (name.startsWith('?')) return undefined;
    const shared = this.shared.findType(name);
    if (shared && FRAMEWORK_IDS.has(shared.ns)) return shared;
    const own = this.project.cs.typesByName(name).filter((t) => isElementKind(t) && !t.generics.length);
    return own.length === 1 ? this.adapt(own[0]) : shared;
  }

  override typesIn(nsId: string): CatalogType[] {
    this.sync();
    if (!nsId.startsWith('cs:')) return this.shared.typesIn(nsId);
    const out = new Map<string, CatalogType>();
    for (const ns of nsId.slice(3).split('|')) {
      for (const info of this.project.cs.typesIn(ns)) {
        if (isElementKind(info) && !info.generics.length && info.access !== 'private' && info.fullName === (ns ? `${ns}.${info.name}` : info.name)) out.set(info.name, this.adapt(info));
      }
      for (const id of this.sharedIds(ns)) for (const t of this.shared.typesIn(id)) if (!out.has(t.name)) out.set(t.name, t);
    }
    return Array.from(out.values());
  }

  override hasUnknownBase(t: CatalogType): boolean {
    const { types, complete } = this.chain(t);
    // until the first scan finished a member may simply not be indexed yet
    return !complete || types.some((x) => this.openTypes.has(x) || (!this.project.ready && x.ns.startsWith('cs:')));
  }

  override attachedProp(ownerName: string, prop: string, nsId = 'presentation'): MemberRef<PropDef> | undefined {
    this.sync();
    if (!nsId.startsWith('cs:')) return this.shared.attachedProp(ownerName, prop, nsId);
    const owner = this.getType(nsId, ownerName);
    return owner ? this.attachedOf(owner).find((a) => a.name === prop) : undefined;
  }

  /** Unprefixed attached properties: never project ones (those need their xmlns prefix). */
  override allAttached(): MemberRef<PropDef>[] {
    const own = new Set(this.project.cs.allNamespaces().filter((ns) => this.project.cs.typesIn(ns).length).flatMap((ns) => this.sharedIds(ns)).flatMap((id) => this.shared.nsIdsFor(id)));
    return this.shared.allAttached().filter((a) => !own.has(a.owner.ns));
  }

  // ---- everything else is the shared catalog's
  override nsIdsFor(nsId: string): string[] {
    return nsId.startsWith('cs:') ? [nsId] : this.shared.nsIdsFor(nsId);
  }
  override allTypes(): IterableIterator<CatalogType> {
    return this.shared.allTypes();
  }
  override subtypesOf(baseName: string): CatalogType[] {
    return this.shared.subtypesOf(baseName);
  }
  override extraNamespaces(): string[] {
    return this.shared.extraNamespaces();
  }
  override suggestedPrefixes(): [string, string][] {
    return this.shared.suggestedPrefixes();
  }
  override enumNames(): string[] {
    return this.shared.enumNames();
  }
  override statics(typeName: string): string[] | undefined {
    return this.shared.statics(typeName);
  }
  override staticTypeNames(): string[] {
    return this.shared.staticTypeNames();
  }
  override directive(nsId: string, name: string): PropDef | undefined {
    return this.shared.directive(nsId, name);
  }
  override directivesOf(nsId: string): [string, PropDef][] {
    return this.shared.directivesOf(nsId);
  }
  override get typeCount(): number {
    return this.shared.typeCount;
  }
}

const cache = new WeakMap<WpfProject, WeakMap<Catalog, ProjectCatalog>>();

/** The overlay for `project` (cached). Passing an overlay back returns the right one for its shared catalog. */
export function projectCatalog(project: WpfProject, catalog: Catalog): ProjectCatalog {
  const shared = catalog instanceof ProjectCatalog ? catalog.shared : catalog;
  let byBase = cache.get(project);
  if (!byBase) cache.set(project, (byBase = new WeakMap()));
  let hit = byBase.get(shared);
  if (!hit) byBase.set(shared, (hit = new ProjectCatalog(shared, project)));
  return hit;
}
