import type { MarkupContext, MarkupExtension } from '../parser/markup';
import { contextAt, isMarkupValue, parseMarkup } from '../parser/markup';
import { isNameChar } from '../parser/parse';
import { nodeAt } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';

export type CompletionContext =
  | { kind: 'none' }
  | { kind: 'element'; parent: XamlElement | null; prefix: string; range: Range }
  | { kind: 'endTag'; open: XamlElement[]; prefix: string; range: Range; hasGt: boolean }
  | { kind: 'attributeName'; element: XamlElement; prefix: string; range: Range; existing: Set<string>; hasEquals: boolean }
  | { kind: 'attributeValue'; element: XamlElement; attribute: XamlAttribute; prefix: string; range: Range; needsQuotes: boolean }
  | { kind: 'markup'; element: XamlElement; attribute: XamlAttribute; root: MarkupExtension; mctx: MarkupContext; range: Range }
  | { kind: 'text'; element: XamlElement | null; prefix: string };

const inAny = (list: Range[], o: number): boolean => list.some((r) => o > r.start && o < r.end);

function wordEnd(text: string, from: number): number {
  let e = from;
  while (e < text.length && isNameChar(text.charCodeAt(e))) e++;
  return e;
}

/** Decides what kind of completion the caret position calls for (works on half-typed code). */
export function completionContext(doc: XamlDocument, offset: number): CompletionContext {
  const text = doc.text;
  if (inAny(doc.comments, offset) || inAny(doc.cdata, offset)) return { kind: 'none' };
  const n = nodeAt(doc, offset);
  let ws = offset;
  while (ws > 0 && isNameChar(text.charCodeAt(ws - 1))) ws--;
  const before = text.charCodeAt(ws - 1);
  const before2 = text.charCodeAt(ws - 2);

  // `<Name|` — element name being typed
  if (before === 60 && (n.location === 'content' || n.location === 'outside' || n.location === 'startTagName')) {
    const self = n.location === 'startTagName' && n.element && n.element.startTag.start === ws - 1 ? n.element : null;
    const parent = self ? self.parent : n.element;
    return { kind: 'element', parent, prefix: text.slice(ws, offset), range: { start: ws, end: wordEnd(text, offset) } };
  }
  // `</Name|` — end tag being typed
  if (before === 47 && before2 === 60) {
    let start: XamlElement | null = n.element;
    if (n.location === 'endTagName' && n.element) start = n.element;
    const open: XamlElement[] = [];
    for (let e = start; e; e = e.parent) if (!e.endTag || n.location === 'endTagName') open.push(e);
    const end = wordEnd(text, offset);
    return { kind: 'endTag', open, prefix: text.slice(ws, offset), range: { start: ws, end }, hasGt: text.charCodeAt(end) === 62 };
  }
  const el = n.element;
  if (!el) return { kind: 'none' };
  switch (n.location) {
    case 'startTagName':
      return { kind: 'none' };
    case 'attributeName': {
      const a = n.attribute as XamlAttribute;
      const existing = new Set(el.attributes.filter((x) => x !== a).map((x) => x.name.full));
      return { kind: 'attributeName', element: el, prefix: text.slice(a.name.range.start, offset), range: { start: a.name.range.start, end: Math.max(a.name.range.end, offset) }, existing, hasEquals: a.hasEquals };
    }
    case 'startTagSpace': {
      const existing = new Set(el.attributes.map((x) => x.name.full));
      return { kind: 'attributeName', element: el, prefix: '', range: { start: offset, end: offset }, existing, hasEquals: false };
    }
    case 'attributeEquals': {
      const a = n.attribute as XamlAttribute;
      return { kind: 'attributeValue', element: el, attribute: a, prefix: '', range: { start: offset, end: offset }, needsQuotes: true };
    }
    case 'attributeValue': {
      const a = n.attribute as XamlAttribute;
      if (a.quote === '' && !a.hasEquals) return { kind: 'none' };
      if (a.terminated && offset > a.valueRange.end) {
        const existing = new Set(el.attributes.map((x) => x.name.full));
        return { kind: 'attributeName', element: el, prefix: '', range: { start: offset, end: offset }, existing, hasEquals: false };
      }
      if (offset < a.valueRange.start) return { kind: 'none' };
      if (isMarkupValue(a.raw)) {
        const root = parseMarkup(a.raw, a.valueRange.start);
        const mctx = root ? contextAt(root, offset) : null;
        if (root && mctx) {
          const end = wordEnd(text, offset);
          return { kind: 'markup', element: el, attribute: a, root, mctx, range: { start: mctx.replace.start, end: Math.min(Math.max(end, offset), a.valueRange.end) } };
        }
        return { kind: 'none' };
      }
      const needsQuotes = a.quote === '';
      return { kind: 'attributeValue', element: el, attribute: a, prefix: text.slice(a.valueRange.start, offset), range: { start: a.valueRange.start, end: Math.max(a.valueRange.end, offset) }, needsQuotes };
    }
    case 'content':
      return { kind: 'text', element: el, prefix: text.slice(ws, offset) };
    default:
      return { kind: 'none' };
  }
}
