import type { Catalog } from '../catalog/catalog';
import { isNameChar } from '../parser/parse';
import { elementAt, findAttribute, nodeAt } from '../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../parser/types';
import { resolveElement } from './resolve';
import type { FoldingEntry, SymbolKindName, XamlSymbol } from './types';

const MAX_SYMBOLS = 3000;
const DETAIL_ATTRS = ['x:Name', 'Name', 'x:Key', 'Header', 'Title', 'Content', 'Text', 'TargetType', 'Property'];

function detailOf(el: XamlElement): string {
  for (const n of DETAIL_ATTRS) {
    const a = findAttribute(el, n);
    if (a && a.value && !a.value.startsWith('{')) return a.value.length > 40 ? `${a.value.slice(0, 40)}…` : a.value;
  }
  return '';
}

function kindOf(cat: Catalog, el: XamlElement): SymbolKindName {
  if (el.isPropertyElement) return 'property';
  const t = resolveElement(cat, el).type;
  if (!el.parent && t && ['Window', 'Page', 'UserControl', 'Application', 'NavigationWindow'].includes(t.name)) return 'class';
  if (t && (t.kind === 'template' || t.name === 'Style')) return 'function';
  if (findAttribute(el, 'x:Key')) return 'key';
  if (t?.kind === 'panel' || t?.name === 'Border' || t?.name === 'ScrollViewer') return 'struct';
  if (findAttribute(el, 'x:Name') || findAttribute(el, 'Name')) return 'field';
  if (t?.kind === 'resource' || t?.kind === 'brush') return 'variable';
  return 'object';
}

export function documentSymbols(cat: Catalog, doc: XamlDocument): XamlSymbol[] {
  let count = 0;
  const build = (el: XamlElement): XamlSymbol | null => {
    if (!el.name.full || count >= MAX_SYMBOLS) return null;
    count++;
    const sym: XamlSymbol = { name: el.name.full, detail: detailOf(el), kind: kindOf(cat, el), range: el.range, selectionRange: el.name.range, children: [] };
    for (const c of el.children) {
      const s = build(c);
      if (s) sym.children.push(s);
    }
    return sym;
  };
  const out: XamlSymbol[] = [];
  for (const r of doc.roots) {
    const s = build(r);
    if (s) out.push(s);
  }
  return out;
}

export function foldingRanges(doc: XamlDocument): FoldingEntry[] {
  const out: FoldingEntry[] = [];
  const li = doc.lineIndex;
  const line = (o: number): number => li.positionAt(o).line;
  for (const el of doc.elements) {
    const sl = line(el.startTag.start);
    if (el.endTag) {
      const el2 = line(el.endTag.start);
      if (el2 > sl) out.push({ startLine: sl, endLine: el2 - 1 > sl ? el2 - 1 : el2 });
    } else {
      const e = line(Math.max(el.startTag.start, el.startTag.end - 1));
      if (e > sl) out.push({ startLine: sl, endLine: e });
    }
  }
  const regions: number[] = [];
  for (const c of doc.comments) {
    const s = line(c.start);
    const e = line(c.end);
    const body = doc.text.slice(c.start + 4, Math.min(c.end - 3, c.start + 80)).trim();
    if (/^#?region\b/i.test(body)) regions.push(s);
    else if (/^#?end\s*region\b/i.test(body)) {
      const st = regions.pop();
      if (st !== undefined && e > st) out.push({ startLine: st, endLine: e, kind: 'region' });
    } else if (e > s) out.push({ startLine: s, endLine: e, kind: 'comment' });
  }
  return out.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
}

const push = (list: Range[], r: Range): void => {
  const last = list[list.length - 1];
  if (r.end <= r.start) return;
  if (!last || (r.start <= last.start && r.end >= last.end && (r.start < last.start || r.end > last.end))) list.push(r);
};

/** Ranges from the innermost token outwards (token → value → attribute → start tag → element → parents). */
export function selectionChain(doc: XamlDocument, offset: number): Range[] {
  const out: Range[] = [];
  const text = doc.text;
  const n = nodeAt(doc, offset);
  const el = n.element;
  const isWord = (c: number): boolean => isNameChar(c) || c === 35;
  let ws = offset;
  let we = offset;
  while (ws > 0 && isWord(text.charCodeAt(ws - 1))) ws--;
  while (we < text.length && isWord(text.charCodeAt(we))) we++;
  if (el) {
    if (n.location === 'startTagName') push(out, el.name.range);
    else if (n.location === 'endTagName' && el.endTagName) push(out, el.endTagName.range);
    else if (n.attribute) {
      const a = n.attribute;
      if (n.location === 'attributeValue') {
        push(out, { start: Math.max(ws, a.valueRange.start), end: Math.min(we, a.valueRange.end) });
        push(out, a.valueRange);
        if (a.quote) push(out, { start: a.valueRange.start - 1, end: a.terminated ? a.valueRange.end + 1 : a.valueRange.end });
      } else push(out, a.name.range);
      push(out, a.fullRange);
    } else if (n.location === 'content') {
      const seg = el.text.find((t) => offset >= t.start && offset <= t.end);
      if (seg) {
        push(out, { start: ws, end: we });
        push(out, seg);
      }
    }
    if (n.location === 'startTagName' || n.location === 'attributeName' || n.location === 'attributeValue' || n.location === 'startTagSpace') push(out, el.startTag);
    if (n.location === 'endTagName' || n.location === 'endTag') push(out, el.endTag as Range);
    if (el.children.length && el.endTag && el.startTag.end < el.endTag.start && n.location === 'content') push(out, { start: el.startTag.end, end: el.endTag.start });
    for (let e: XamlElement | null = el; e; e = e.parent) {
      push(out, e.range);
      if (e.parent && e.parent.endTag) push(out, { start: e.parent.startTag.end, end: e.parent.endTag.start });
    }
  }
  return out;
}

/** Start and end tag name ranges that should be renamed together, or null. */
export function linkedNameRanges(doc: XamlDocument, offset: number): Range[] | null {
  const n = nodeAt(doc, offset);
  const el = n.element;
  if (!el || !el.endTag || !el.endTagName || el.selfClosing) return null;
  if (n.location !== 'startTagName' && n.location !== 'endTagName') return null;
  if (el.name.full !== el.endTagName.full) return null;
  return [el.name.range, el.endTagName.range];
}

export interface AutoCloseEdit {
  /** Offset to insert at. */
  at: number;
  text: string;
  /** Where the caret should be afterwards. */
  caret: number;
}

/**
 * Auto-close edits. `offset` is the caret position right after the typed character (`>` or `/`).
 * `>`: `<Button|>` → insert `</Button>` after the caret. `/` after `<`: `</|` → complete with the nearest open element.
 */
export function autoCloseEdit(doc: XamlDocument, offset: number, typed: '>' | '/'): AutoCloseEdit | null {
  const text = doc.text;
  if (typed === '>') {
    if (text.charCodeAt(offset - 1) !== 62 || text.charCodeAt(offset - 2) === 47) return null;
    const el = elementAt(doc, offset - 1);
    const cand = el && el.startTag.end === offset ? el : doc.elements.find((e) => e.startTag.end === offset);
    if (!cand || cand.selfClosing || cand.startTagUnterminated || cand.endTag || !cand.name.full) return null;
    if (text.startsWith(`</${cand.name.full}`, offset)) return null;
    return { at: offset, text: `</${cand.name.full}>`, caret: offset };
  }
  if (text.charCodeAt(offset - 1) !== 47 || text.charCodeAt(offset - 2) !== 60) return null;
  for (let e = elementAt(doc, offset); e; e = e.parent) {
    if (e.startTagUnterminated || !e.name.full) continue;
    if (e.endTag && e.endTag.start < offset) continue;
    const t = `${e.name.full}>`;
    if (text.startsWith(t, offset)) return null;
    return { at: offset, text: t, caret: offset + t.length };
  }
  return null;
}
