import type { Catalog, MemberRef } from '../catalog/catalog';
import type { CatalogType, PropDef } from '../catalog/schema';
import type { XamlElement } from '../parser/types';
import { itemTypeOf, resolveElement } from './resolve';

/**
 * Where an attached property may be used (mirrors the `AttachedPropertyBrowsable*` attributes and the getter's first parameter
 * of dotnet/wpf). This file is the ONE place that decides; completion, hover and diagnostics call `isAttachedApplicable`.
 */
export type ParentInfo = { known: false } | { known: true; type: CatalogType };
const UNKNOWN: ParentInfo = { known: false };
const ANY_DO = new Set(['DependencyObject', 'object', 'IInputElement', 'Visual', 'DispatcherObject']);
/** Parents whose children are not "layout children" (resources, templates …): never judged. */
const NEUTRAL_KINDS = new Set(['resource', 'template', 'ext', 'animation']);
const NEUTRAL_NAMES = new Set(['Style', 'Setter', 'Trigger', 'DataTrigger', 'ResourceDictionary', 'Storyboard', 'VisualState', 'VisualStateGroup']);

/**
 * The element that decides "children of X" for `el`: its parent, looking through a collection property element
 * (`<StackPanel.Children>`); unresolvable parents (unknown/third-party types, template roots, resources) are `unknown` → show.
 */
export function attachedParent(cat: Catalog, el: XamlElement): ParentInfo {
  let p = el.parent;
  if (!p) return UNKNOWN;
  if (p.isPropertyElement) {
    const info = resolveElement(cat, p);
    const item = info.prop && !info.attached ? itemTypeOf(info.prop.def.type) : null;
    if (!item || !cat.isSubtypeName(item, 'UIElement') || !p.parent) return UNKNOWN;
    p = p.parent;
  }
  const pi = resolveElement(cat, p);
  if (!pi.type || !pi.complete) return UNKNOWN;
  if (NEUTRAL_KINDS.has(pi.type.kind) || NEUTRAL_NAMES.has(pi.type.name)) return UNKNOWN;
  return { known: true, type: pi.type };
}

export interface Applicability {
  ok: boolean;
  reason?: string;
}

function ancestorMatches(cat: Catalog, el: XamlElement, owners: readonly string[]): boolean | null {
  // null = undecidable (an unknown ancestor on the way up)
  for (let p: XamlElement | null = el.parent; p; p = p.parent) {
    if (p.isPropertyElement) continue;
    const pi = resolveElement(cat, p);
    if (!pi.type || !pi.complete) return null;
    if (owners.some((o) => cat.isSubtype(pi.type as CatalogType, o))) return true;
  }
  return false;
}

/**
 * Hard applicability (what WPF's designers enforce): getter target type, `ForType`, `ForChildren`.
 * `elType` undefined / incomplete / `parent` unknown ⇒ `ok` (never a false positive).
 */
export function attachedApplicability(cat: Catalog, ref: MemberRef<PropDef>, element: XamlElement, parent: ParentInfo = attachedParent(cat, element)): Applicability {
  const def = ref.def;
  const info = resolveElement(cat, element);
  const et = info.type;
  const full = `${ref.owner.name}.${ref.name}`;
  if (et && info.complete) {
    if (def.target && !ANY_DO.has(def.target) && !cat.isSubtype(et, def.target)) {
      return { ok: false, reason: `'${full}' can only be set on a ${def.target}, not on '${et.name}'.` };
    }
    const types = def.attachedFor?.types?.filter((t) => !ANY_DO.has(t));
    if (types?.length && !types.some((t) => cat.isSubtype(et, t))) return { ok: false, reason: `'${full}' applies to ${types.join(' / ')} only, not to '${et.name}'.` };
  }
  const kids = def.attachedFor?.children;
  if (kids?.length && !element.parent && et && info.complete && cat.isSubtype(et, 'Window')) {
    return { ok: false, reason: `'${full}' applies to children of a ${kids.join(' / ')}; a Window has no parent.` };
  }
  if (kids?.length) {
    if (def.attachedFor?.descendants) {
      if (ancestorMatches(cat, element, kids) === false) return { ok: false, reason: `'${full}' applies to elements inside a ${kids.join(' / ')}.` };
    } else if (parent.known && !kids.some((k) => cat.isSubtype(parent.type, k))) {
      return { ok: false, reason: `'${full}' applies to direct children of a ${kids.join(' / ')}, but the parent is '${parent.type.name}'. WPF ignores it here.` };
    }
  }
  return { ok: true };
}

export const isAttachedApplicable = (cat: Catalog, ref: MemberRef<PropDef>, element: XamlElement, parent?: ParentInfo): boolean => attachedApplicability(cat, ref, element, parent).ok;

/** Heuristic relevance (not enforced by WPF): `VirtualizingPanel.*` is only interesting on items controls. */
export function isAttachedRelevant(cat: Catalog, ref: MemberRef<PropDef>, element: XamlElement): boolean {
  const rel = ref.def.attachedFor?.relevant;
  if (!rel?.length) return true;
  const info = resolveElement(cat, element);
  if (!info.type || !info.complete) return true;
  const t = info.type;
  return rel.some((r) => cat.isSubtype(t, r));
}

/** Applicability for a bare element TYPE (Setter.Property lists, no position known): target/ForType rules only. */
export function attachedApplicableToType(cat: Catalog, ref: MemberRef<PropDef>, type: CatalogType | undefined): boolean {
  if (!type || cat.hasUnknownBase(type)) return true;
  const def = ref.def;
  if (def.target && !ANY_DO.has(def.target) && !cat.isSubtype(type, def.target)) return false;
  const types = def.attachedFor?.types?.filter((t) => !ANY_DO.has(t));
  if (types?.length && !types.some((t) => cat.isSubtype(type, t))) return false;
  const rel = def.attachedFor?.relevant;
  if (rel?.length && !rel.some((r) => cat.isSubtype(type, r))) return false;
  return true;
}
