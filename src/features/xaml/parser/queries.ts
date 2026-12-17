import type { Range, XamlAttribute, XamlDocument, XamlElement } from './types';

export type NodeLocation =
  | 'outside'
  | 'startTagName'
  | 'attributeName'
  | 'attributeEquals'
  | 'attributeValue'
  | 'startTagSpace'
  | 'endTagName'
  | 'endTag'
  | 'content';

export interface NodeAt {
  element: XamlElement | null;
  location: NodeLocation;
  attribute?: XamlAttribute;
}

const inRange = (r: Range, o: number): boolean => o >= r.start && o <= r.end;

function containsOffset(el: XamlElement, offset: number): boolean {
  if (offset <= el.range.start) return false;
  if (offset < el.range.end) return true;
  return offset === el.range.end && (el.unclosed || el.startTagUnterminated);
}

/** Deepest element that contains the offset (see `containsOffset` for boundary rules). */
export function elementAt(doc: XamlDocument, offset: number): XamlElement | null {
  let list: XamlElement[] = doc.roots;
  let found: XamlElement | null = null;
  for (;;) {
    let hit: XamlElement | null = null;
    // children are sorted by position: binary search for the last child starting before the offset
    let lo = 0;
    let hi = list.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].range.start < offset) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (idx >= 0 && containsOffset(list[idx], offset)) hit = list[idx];
    if (!hit) return found;
    found = hit;
    list = hit.children;
  }
}

export function attributeAt(el: XamlElement, offset: number): XamlAttribute | undefined {
  for (const a of el.attributes) if (offset >= a.fullRange.start && offset <= a.fullRange.end) return a;
  return undefined;
}

export function inStartTag(el: XamlElement, offset: number): boolean {
  const st = el.startTag;
  if (offset <= st.start) return false;
  return offset < st.end || (offset === st.end && el.startTagUnterminated);
}

/** Classifies the position relative to the deepest element. */
export function nodeAt(doc: XamlDocument, offset: number): NodeAt {
  const el = elementAt(doc, offset);
  if (!el) return { element: null, location: 'outside' };
  if (inStartTag(el, offset)) {
    if (inRange(el.name.range, offset)) return { element: el, location: 'startTagName' };
    const a = attributeAt(el, offset);
    if (a) {
      if (offset <= a.name.range.end) return { element: el, location: 'attributeName', attribute: a };
      if (a.hasEquals && offset <= a.equalsOffset) return { element: el, location: 'attributeName', attribute: a };
      if (a.hasEquals && offset > a.equalsOffset && offset < a.valueRange.start) return { element: el, location: 'attributeEquals', attribute: a };
      return { element: el, location: 'attributeValue', attribute: a };
    }
    return { element: el, location: 'startTagSpace' };
  }
  if (el.endTag && offset > el.endTag.start && offset <= el.endTag.end) {
    if (el.endTagName && inRange(el.endTagName.range, offset)) return { element: el, location: 'endTagName' };
    return { element: el, location: 'endTag' };
  }
  return { element: el, location: 'content' };
}

/** Ancestors from the parent outwards (the element itself is not included). */
export function ancestorsOf(el: XamlElement): XamlElement[] {
  const out: XamlElement[] = [];
  for (let p = el.parent; p; p = p.parent) out.push(p);
  return out;
}

const scopeCache = new WeakMap<XamlElement, Map<string, string>>();

/** prefix → namespace URI visible on the element (default namespace under the `''` key). Cached per element. */
export function namespaceScope(el: XamlElement): Map<string, string> {
  const hit = scopeCache.get(el);
  if (hit) return hit;
  const map = el.parent ? new Map(namespaceScope(el.parent)) : new Map<string, string>([['xml', 'http://www.w3.org/XML/1998/namespace']]);
  for (const a of el.attributes) if (a.isNamespaceDecl && a.nsPrefix !== null) map.set(a.nsPrefix, a.value);
  scopeCache.set(el, map);
  return map;
}

export function resolveNamespace(el: XamlElement, prefix: string): string | undefined {
  return namespaceScope(el).get(prefix);
}

/** Namespace URI of an element's own name. */
export function elementNamespace(el: XamlElement): string | undefined {
  return resolveNamespace(el, el.name.prefix);
}

export function findAttribute(el: XamlElement, full: string): XamlAttribute | undefined {
  for (const a of el.attributes) if (a.name.full === full) return a;
  return undefined;
}

/** Walks the tree depth-first in document order. */
export function walk(doc: XamlDocument, visit: (el: XamlElement) => void): void {
  for (const el of doc.elements) visit(el);
}
