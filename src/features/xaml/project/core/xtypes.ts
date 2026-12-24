import type { CatalogType } from '../../catalog/schema';
import { findAttribute, namespaceScope } from '../../parser/queries';
import type { XamlElement } from '../../parser/types';
import type { Ty } from '../csindex/typeQuery';
import type { TypeInfo } from '../csindex/types';
import { rootOf, xAttr } from '../xutil';
import type { ProjEnv } from './project';

/** A type named in XAML: a project (C#) type or a catalog (framework / extra catalog) type. */
export type XType = { kind: 'cs'; info: TypeInfo } | { kind: 'cat'; type: CatalogType };
/** Source type of a binding path. */
export type BType = { kind: 'cs'; ty: Ty } | { kind: 'cat'; type: CatalogType };

/** `name` in the namespace of `uri`: the C# index first (source wins), then the catalog (framework, extra, reflected). */
export function typeByUri(env: ProjEnv, uri: string, name: string): XType | undefined {
  const nsId = env.cat.nsIdForUri(uri);
  if (!nsId || nsId.startsWith('cs:')) {
    for (const ns of env.p.q.namespacesForUri(uri) ?? []) {
      const info = env.p.q.findType(ns ? `${ns}.${name}` : name);
      if (info) return { kind: 'cs', info };
    }
  }
  const type = nsId ? env.cat.getType(nsId, name) : undefined;
  return type ? { kind: 'cat', type } : undefined;
}

export function resolveXType(env: ProjEnv, scopeEl: XamlElement, prefix: string, name: string): XType | undefined {
  const uri = namespaceScope(scopeEl).get(prefix);
  return uri === undefined ? undefined : typeByUri(env, uri, name);
}

/** Type of an element (for property elements: of the owner). The root with `x:Class` is the code-behind class. */
export function elementXType(env: ProjEnv, el: XamlElement): XType | undefined {
  const local = el.isPropertyElement ? el.ownerName : el.name.local;
  if (!el.parent && !el.isPropertyElement) {
    const cls = xAttr(el, 'Class')?.value;
    const info = cls ? env.p.q.findType(cls) : undefined;
    if (info) return { kind: 'cs', info };
  }
  return resolveXType(env, el, el.name.prefix, local);
}

export function xTypeToB(env: ProjEnv, x: XType): BType {
  return x.kind === 'cs' ? { kind: 'cs', ty: env.p.q.tyOf(x.info) } : x;
}

/** `{x:Type local:Foo}` / `local:Foo` attribute value → type. */
export function typeFromValue(env: ProjEnv, el: XamlElement, value: string, parse: (v: string) => { prefix: string; name: string } | undefined): XType | undefined {
  const r = parse(value);
  return r ? resolveXType(env, el, r.prefix, r.name) : undefined;
}

export function namedElement(env: ProjEnv, name: string, from: XamlElement): XamlElement | undefined {
  let best: XamlElement | undefined;
  for (const el of env.doc.elements) {
    if (el.isPropertyElement) continue;
    const n = xAttr(el, 'Name')?.value ?? findAttribute(el, 'Name')?.value;
    if (n === name) {
      best = el;
      if (el.range.start <= from.range.start && el.range.end >= from.range.end) return el;
    }
  }
  return best;
}

export const isRoot = (el: XamlElement): boolean => rootOf(el) === el;
