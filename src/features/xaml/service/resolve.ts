import type { Catalog, MemberRef } from '../catalog/catalog';
import type { CatalogType, EventDef, PropDef } from '../catalog/schema';
import { elementNamespace, resolveNamespace } from '../parser/queries';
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
    for (const a of e.attributes) if (a.isNamespaceDecl && a.nsPrefix !== null && cat.nsIdForUri(a.value) === nsId) return a.nsPrefix;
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

/** For `<Setter Property="…">`: the property definition on the TargetType of the enclosing Style/Template. */
export function setterTargetType(cat: Catalog, setter: XamlElement): CatalogType | undefined {
  for (let p: XamlElement | null = setter.parent; p; p = p.parent) {
    const t = p.attributes.find((a) => a.name.full === 'TargetType');
    if (t) {
      const m = /^\s*(?:\{\s*x:Type\s+)?(?:[\w]+:)?([A-Za-z_][\w]*)\s*\}?\s*$/.exec(t.value);
      if (m) return cat.findType(m[1]);
    }
  }
  return undefined;
}

export function plainValue(attr: XamlAttribute | undefined): string | undefined {
  if (!attr) return undefined;
  const v = attr.value.trim();
  return v.startsWith('{') ? undefined : v;
}
