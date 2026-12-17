/**
 * XML access through the browser's DOMParser: it is already in the runtime (zero bundle cost) and is a real,
 * namespace-aware, entity-aware parser. Element lookups are by lower-cased localName because MSBuild is
 * case-insensitive and legacy projects use the 2003 xmlns.
 */

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseXml(text: string): { doc?: Document; error?: string } {
  try {
    const doc = new DOMParser().parseFromString(stripBom(text), 'application/xml');
    const err = doc.getElementsByTagName('parsererror')[0];
    if (err) return { error: (err.textContent ?? 'Invalid XML').trim().split('\n')[0].slice(0, 200) };
    if (!doc.documentElement) return { error: 'Empty XML document' };
    return { doc };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Invalid XML' };
  }
}

export function kids(el: Element, name?: string): Element[] {
  const out: Element[] = [];
  const want = name?.toLowerCase();
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const e = n as Element;
    if (!want || (e.localName ?? e.nodeName).toLowerCase() === want) out.push(e);
  }
  return out;
}

export const nameOf = (el: Element): string => (el.localName ?? el.nodeName).toLowerCase();

export function attr(el: Element, name: string): string | undefined {
  const want = name.toLowerCase();
  const attrs = el.attributes;
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    if ((a.localName ?? a.name).toLowerCase() === want) return a.value;
  }
  return undefined;
}

export const text = (el: Element): string => (el.textContent ?? '').trim();

/** Attribute value or the text of a same-named child element (`Version="1"` or `<Version>1</Version>`). */
export function attrOrChild(el: Element, name: string): string | undefined {
  const a = attr(el, name);
  if (a !== undefined) return a;
  const c = kids(el, name)[0];
  return c ? text(c) : undefined;
}
