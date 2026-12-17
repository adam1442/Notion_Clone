import { NS_XAML, NS_XAML_2009 } from '../catalog/schema';
import { findAttribute, namespaceScope, resolveNamespace } from '../parser/queries';
import type { Range, XamlAttribute, XamlElement } from '../parser/types';

export const isXamlNs = (uri: string | undefined): boolean => uri === NS_XAML || uri === NS_XAML_2009;

/** Attribute in the XAML language namespace (`x:Key`, `x:Name`, `x:Class`, …) whatever prefix the file chose. */
export function xAttr(el: XamlElement, local: string): XamlAttribute | undefined {
  for (const a of el.attributes) if (a.name.local === local && a.name.prefix && isXamlNs(resolveNamespace(el, a.name.prefix))) return a;
  return undefined;
}

/** `x:Name`, or the plain `Name` property (FrameworkElement). */
export function nameAttr(el: XamlElement): XamlAttribute | undefined {
  return xAttr(el, 'Name') ?? findAttribute(el, 'Name');
}

export const nameOf = (el: XamlElement): string | undefined => nameAttr(el)?.value || undefined;

export interface TypeRef {
  prefix: string;
  name: string;
}

/** `{x:Type local:Foo}`, `{x:Type Type=local:Foo}`, `local:Foo`, `Foo` → prefix + name. */
export function parseTypeRef(value: string): TypeRef | undefined {
  let v = value.trim();
  const m = /^\{\s*[\w]*:?Type\s+(?:Type\s*=\s*)?([^\s}]+)\s*\}$/u.exec(v);
  if (m) v = m[1];
  else if (v.startsWith('{')) return undefined;
  const t = /^(?:([^\s:{}]+):)?([^\s:{}.]+(?:\+[^\s:{}.]+)*)$/u.exec(v);
  return t ? { prefix: t[1] ?? '', name: t[2] } : undefined;
}

export const inR = (r: Range, o: number): boolean => o >= r.start && o <= r.end;

/** Property-element children of a given property name (`Window.Resources` → the element). */
export function propertyElement(el: XamlElement, prop: string): XamlElement | undefined {
  return el.children.find((c) => c.isPropertyElement && c.propName === prop);
}

export function rootOf(el: XamlElement): XamlElement {
  let r = el;
  while (r.parent) r = r.parent;
  return r;
}

/** Namespace URI → CLR namespace(s) for `clr-namespace:` URIs only (`XmlnsDefinition` URIs go through TypeQuery). */
export function clrNamespaceOf(uri: string | undefined): string | undefined {
  if (!uri || !uri.startsWith('clr-namespace:')) return undefined;
  const rest = uri.slice('clr-namespace:'.length);
  const semi = rest.indexOf(';');
  return (semi < 0 ? rest : rest.slice(0, semi)).trim();
}

export function assemblyOf(uri: string): string | undefined {
  const m = /;\s*assembly\s*=\s*([^;\s]+)/i.exec(uri);
  return m?.[1];
}

/** First prefix in scope for a URI. */
export function prefixFor(el: XamlElement, uri: string): string | undefined {
  for (const [p, u] of namespaceScope(el)) if (u === uri) return p;
  return undefined;
}

/** `Foo` → `foo`, `MyApp.Views` → `views`, avoiding collisions with prefixes already declared. */
export function suggestPrefix(ns: string, taken: Set<string>): string {
  const seg = ns.split('.').filter(Boolean).pop() ?? 'local';
  let base = seg.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!base || /^[0-9]/.test(base)) base = 'local';
  if (!taken.has(base)) return base;
  if (!taken.has('local') && ns.split('.').length > 0 && base !== 'local') {
    // prefer the conventional `local` for the first project namespace
    return 'local';
  }
  for (let i = 2; i < 50; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}_`;
}
