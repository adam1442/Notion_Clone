/** Cursor context inside an MSBuild document (tolerant of half-typed markup). */
import { attrOf, scanXml, type XNode, type XmlScan } from '../scan';

export type CursorContext =
  | { kind: 'tagName'; parent?: XNode; prefix: string; start: number }
  | { kind: 'attrName'; element: string; el?: XNode; prefix: string; start: number }
  | { kind: 'attrValue'; element: string; el?: XNode; attr: string; prefix: string; start: number; end: number }
  | { kind: 'text'; element?: XNode; prefix: string; start: number }
  | { kind: 'none' };

/** Deepest element whose *content* contains `pos`. */
export function enclosingElement(scan: XmlScan, pos: number): XNode | undefined {
  let best: XNode | undefined;
  const walk = (list: XNode[]): void => {
    for (const el of list) {
      if (el.type !== 'element' || el.selfClosing) continue;
      const contentEnd = el.closeStart >= 0 ? el.closeStart : el.end;
      if (pos >= el.openEnd && pos <= contentEnd && el.start < pos) { best = el; walk(el.children); return; }
    }
  };
  walk(scan.top);
  return best;
}

export function cursorContext(text: string, offset: number, scan: XmlScan = scanXml(text)): CursorContext {
  const lt = text.lastIndexOf('<', offset - 1);
  const gt = text.lastIndexOf('>', offset - 1);
  if (lt >= 0 && lt > gt && !text.startsWith('<!--', lt) && text[lt + 1] !== '/' && text[lt + 1] !== '?') {
    const tag = text.slice(lt, offset);
    const nm = /^<([\w.:-]*)/.exec(tag);
    const name = nm ? nm[1] : '';
    if (tag.length === 1 + name.length) return { kind: 'tagName', parent: enclosingElement(scan, lt), prefix: name, start: lt + 1 };
    let quote = '';
    let valueStart = -1;
    for (let i = 1 + name.length; i < tag.length; i++) {
      const c = tag[i];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") { quote = c; valueStart = lt + i + 1; }
    }
    const el = scan.top.length ? findStart(scan, lt) : undefined;
    if (quote) {
      const before = text.slice(lt, valueStart - 1);
      const an = /([\w.:-]+)\s*=\s*$/.exec(before);
      let end = offset;
      while (end < text.length && text[end] !== quote && text[end] !== '\n' && text[end] !== '<') end++;
      return { kind: 'attrValue', element: name, el, attr: an ? an[1] : '', prefix: text.slice(valueStart, offset), start: valueStart, end };
    }
    const ap = /[\w.:-]*$/.exec(tag);
    return { kind: 'attrName', element: name, el, prefix: ap ? ap[0] : '', start: offset - (ap ? ap[0].length : 0) };
  }
  const el = enclosingElement(scan, offset);
  const gtPos = text.lastIndexOf('>', offset - 1);
  const ls = Math.max(gtPos + 1, text.lastIndexOf('\n', offset - 1) + 1, el ? el.openEnd : 0);
  return { kind: 'text', element: el, prefix: text.slice(ls, offset), start: ls };
}

function findStart(scan: XmlScan, start: number): XNode | undefined {
  let found: XNode | undefined;
  const walk = (list: XNode[]): void => {
    for (const n of list) {
      if (n.type !== 'element') continue;
      if (n.start === start) { found = n; return; }
      if (start > n.start && start < n.end) walk(n.children);
    }
  };
  walk(scan.top);
  return found;
}

/** `$(Name)` or `@(Name)` token around the offset. */
export function referenceAt(text: string, offset: number): { kind: '$' | '@'; name: string; start: number; end: number } | null {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const lineEnd = text.indexOf('\n', offset);
  const line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd);
  const re = /([$@])\(([A-Za-z_][\w.-]*)\)/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const s = lineStart + m.index;
    if (offset >= s && offset <= s + m[0].length) return { kind: m[1] as '$' | '@', name: m[2], start: s, end: s + m[0].length };
  }
  return null;
}

export const attrValueOf = (el: XNode | undefined, name: string): string | undefined => (el ? attrOf(el, name)?.value : undefined);
