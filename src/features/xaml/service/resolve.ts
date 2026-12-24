import type { Catalog, MemberRef } from '../catalog/catalog';
import type { CatalogType, EventDef, PropDef } from '../catalog/schema';
import { elementNamespace, namespaceScope, resolveNamespace } from '../parser/queries';
import type { XamlAttribute, XamlElement } from '../parser/types';

export interface ElementInfo {
  el: XamlElement;
  nsId: string | null;
  /** Type of the element (for property elements: the owner type). */
  type?: CatalogType;
  /** Property targeted by a property element. */
  prop?: MemberRef<PropDef>;
  /** Property element where the property is attached (`Grid.Row` as an element). */
  attached?: boolean;
  /** Type and every base were found in the catalog. */
  complete: boolean;
}

export function resolveElement(cat: Catalog, el: XamlElement): ElementInfo {
  const nsId = cat.nsIdForUri(elementNamespace(el));
  const local = el.isPropertyElement ? el.ownerName : el.name.local;
  const type = nsId ? cat.getType(nsId, local) : undefined;
  const info: ElementInfo = { el, nsId, type, complete: type ? !cat.hasUnknownBase(type) : false };
  if (type && el.isPropertyElement) {
    const p = cat.props(type).get(el.propName);
    if (p) info.prop = p;
    else {
      const a = cat.attachedProp(type.name, el.propName, type.ns);
      if (a) {
        info.prop = a;
        info.attached = true;
      }
    }
  }
  return info;
}

export type AttrKind = 'xmlns' | 'directive' | 'property' | 'attached' | 'event' | 'unknown' | 'foreign' | 'xml';

export interface AttrInfo {
  kind: AttrKind;
  prop?: MemberRef<PropDef>;
  event?: MemberRef<EventDef>;
  directive?: PropDef;
  /** Namespace id the attribute prefix resolves to (`xaml`, `blend`, `mc`, …). */
  nsId: string | null;
  /** Owner type of an attached property. */
  owner?: CatalogType;
}

export function resolveAttribute(cat: Catalog, info: ElementInfo, attr: XamlAttribute): AttrInfo {
  const n = attr.name;
  if (attr.isNamespaceDecl) return { kind: 'xmlns', nsId: null };
  const dot = n.local.indexOf('.');
  if (n.prefix) {
    const nsId = cat.nsIdForUri(resolveNamespace(attr.element, n.prefix));
    if (n.prefix === 'xml') return { kind: 'xml', nsId: 'xml', directive: cat.directive('xml', n.local) };
    if (nsId === 'xaml' || nsId === 'blend' || nsId === 'mc') {
      const d = cat.directive(nsId, n.local);
      return { kind: d ? 'directive' : 'unknown', nsId, directive: d };
    }
    if (nsId && dot > 0) {
      const a = cat.attachedProp(n.local.slice(0, dot), n.local.slice(dot + 1), nsId);
      if (a) return { kind: 'attached', prop: a, owner: a.owner, nsId };
      // `local:Card.Title` on a Card: the type's own member, written with its prefix
      const own = cat.getType(nsId, n.local.slice(0, dot));
      if (own && info.type && cat.isSubtype(info.type, own.name)) {
        const p = cat.props(info.type).get(n.local.slice(dot + 1));
        if (p) return { kind: 'property', prop: p, nsId };
      }
    }
    return { kind: 'foreign', nsId };
  }
  if (dot > 0) {
    const ownerName = n.local.slice(0, dot);
    const prop = n.local.slice(dot + 1);
    const a = cat.attachedProp(ownerName, prop);
    if (a) return { kind: 'attached', prop: a, owner: a.owner, nsId: 'presentation' };
    // `Button.Foreground` on a Button (owner is the type itself or a base): a regular property
    const own = cat.findType(ownerName);
    if (own && info.type && cat.isSubtype(info.type, own.name)) {
      const p = cat.props(info.type).get(prop);
      if (p) return { kind: 'property', prop: p, nsId: 'presentation' };
    }
    return { kind: 'unknown', nsId: 'presentation', owner: own };
  }
  if (info.type) {
    const p = cat.props(info.type).get(n.local);
    if (p) return { kind: 'property', prop: p, nsId: 'presentation' };
    const ev = cat.events(info.type).get(n.local);
    if (ev) return { kind: 'event', event: ev, nsId: 'presentation' };
  }
  return { kind: 'unknown', nsId: 'presentation' };
}

/** Prefix bound to a namespace id in the scope of `el` (first match), or undefined. */
export function prefixFor(cat: Catalog, el: XamlElement | null, nsId: string): string | undefined {
  if (!el) return undefined;
  for (let e: XamlElement | null = el; e; e = e.parent) {
    for (const a of e.attributes) if (a.isNamespaceDecl && a.nsPrefix !== null && cat.nsIdsFor(cat.nsIdForUri(a.value) ?? '').includes(nsId)) return a.nsPrefix;
  }
  return undefined;
}

/** All (prefix, nsId) pairs visible on `el`. */
export function visiblePrefixes(cat: Catalog, el: XamlElement): { prefix: string; nsId: string }[] {
  const seen = new Set<string>();
  const out: { prefix: string; nsId: string }[] = [];
  for (let e: XamlElement | null = el; e; e = e.parent) {
    for (const a of e.attributes) {
      if (!a.isNamespaceDecl || a.nsPrefix === null || seen.has(a.nsPrefix)) continue;
      seen.add(a.nsPrefix);
      const id = cat.nsIdForUri(a.value);
      if (id) out.push({ prefix: a.nsPrefix, nsId: id });
    }
  }
  return out;
}

/** Strips a trailing `[]`; returns the collection item type or null. */
export function itemTypeOf(type: string): string | null {
  return type.endsWith('[]') ? type.slice(0, -2) : null;
}

const TYPE_REF = /^\s*(?:\{\s*(?:x:)?Type\s+)?(?:([\w]+):)?([A-Za-z_][\w]*)\s*\}?\s*$/;

/** `Button`, `local:Card`, `{x:Type local:Card}` written on `el` → type, honouring the prefix. */
function typeByRef(cat: Catalog, el: XamlElement, value: string): CatalogType | undefined {
  const m = TYPE_REF.exec(value);
  if (!m) return undefined;
  const nsId = cat.nsIdForUri(namespaceScope(el).get(m[1] ?? ''));
  return (nsId ? cat.getType(nsId, m[2]) : undefined) ?? cat.findType(m[2]);
}

/** `Grid.Row` or `local:Owner.Name` written as text on `el` → the attached property. */
export function attachedByRef(cat: Catalog, el: XamlElement, ref: string): MemberRef<PropDef> | undefined {
  const m = /^(?:([\w-]+):)?(\w+)\.(\w+)$/.exec(ref);
  if (!m) return undefined;
  if (!m[1]) return cat.attachedProp(m[2], m[3]);
  const nsId = cat.nsIdForUri(namespaceScope(el).get(m[1]));
  return nsId ? cat.attachedProp(m[2], m[3], nsId) : undefined;
}

function findKeyed(root: XamlElement, key: string): XamlElement | undefined {
  const stack: XamlElement[] = [root];
  let n = 0;
  while (stack.length && n++ < 5000) {
    const e = stack.pop() as XamlElement;
    if (e.attributes.some((a) => a.name.full.endsWith(':Key') && a.value.trim() === key)) return e;
    for (const c of e.children) stack.push(c);
  }
  return undefined;
}

/** `TargetType` of a Style, following `BasedOn={StaticResource Key}` chains inside the document (≤ 6 hops). */
function styleTarget(cat: Catalog, style: XamlElement, hops = 0): CatalogType | undefined {
  const t = style.attributes.find((a) => a.name.full === 'TargetType');
  if (t) return typeByRef(cat, style, t.value);
  const b = style.attributes.find((a) => a.name.full === 'BasedOn');
  const key = b ? /^\{\s*(?:StaticResource|DynamicResource)\s+(?:ResourceKey\s*=\s*)?([^\s}]+)\s*\}$/.exec(b.value.trim())?.[1] : undefined;
  if (!key || hops > 5) return undefined;
  let root = style;
  while (root.parent) root = root.parent;
  const target = findKeyed(root, key);
  return target && target !== style ? styleTarget(cat, target, hops + 1) : undefined;
}

/** Elements with a name (x:Name / Name) inside the nearest enclosing template (targets of `Setter TargetName`, `Trigger SourceName`). */
export function templateNames(el: XamlElement): { name: string; el: XamlElement }[] {
  let tpl: XamlElement | null = null;
  for (let p: XamlElement | null = el.parent; p; p = p.parent) if (!p.isPropertyElement && /Template$/.test(p.name.local)) { tpl = p; break; }
  const out: { name: string; el: XamlElement }[] = [];
  if (!tpl) return out;
  const stack: XamlElement[] = [tpl];
  while (stack.length) {
    const e = stack.pop() as XamlElement;
    const n = e.attributes.find((a) => a.name.local === 'Name' && !a.value.startsWith('{'))?.value.trim();
    if (n) out.push({ name: n, el: e });
    for (const c of e.children) stack.push(c);
  }
  return out;
}

/**
 * For `<Setter Property="…">`, `Trigger`, `Condition`, `MultiTrigger`, `DataTrigger` …: the type whose properties are meant — the
 * `TargetType` of the enclosing Style/ControlTemplate (also through `Style.Triggers`/`ControlTemplate.Triggers`, `{x:Type}` forms,
 * `BasedOn` chains), a template's `DataType`, or the element named by `TargetName`/`SourceName` inside the template.
 */
export function setterTargetType(cat: Catalog, setter: XamlElement): CatalogType | undefined {
  const named = setter.attributes.find((a) => a.name.full === 'TargetName' || a.name.full === 'SourceName')?.value.trim();
  if (named && !named.startsWith('{')) {
    const hit = templateNames(setter).find((x) => x.name === named);
    if (hit) return resolveElement(cat, hit.el).type;
  }
  for (let p: XamlElement | null = setter.parent; p; p = p.parent) {
    if (p.isPropertyElement) continue;
    if (p.name.local === 'Style') {
      const t = styleTarget(cat, p);
      if (t) return t;
      continue;
    }
    const t = p.attributes.find((a) => a.name.full === 'TargetType') ?? (p.name.local.endsWith('DataTemplate') ? p.attributes.find((a) => a.name.full === 'DataType') : undefined);
    if (t) return typeByRef(cat, p, t.value);
  }
  return undefined;
}

export function plainValue(attr: XamlAttribute | undefined): string | undefined {
  if (!attr) return undefined;
  const v = attr.value.trim();
  return v.startsWith('{') ? undefined : v;
}
