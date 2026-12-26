import type { SourceSpan } from './protocol';
import { buildIndex, type PreviewIndex } from './store';

/**
 * The picture on screen may be older than the buffer. Its source positions are carried over to the current text through the common
 * prefix / suffix of the two texts: a position is translated only when that is unambiguous, otherwise the element is dropped. So a
 * lookup is either right or empty — never a jump to unrelated text.
 */
export function remapIndex(ix: PreviewIndex, from: string, to: string): PreviewIndex {
  const max = Math.min(from.length, to.length);
  let prefix = 0;
  while (prefix < max && from.charCodeAt(prefix) === to.charCodeAt(prefix)) prefix++;
  let suffix = 0;
  while (suffix < max && from.charCodeAt(from.length - 1 - suffix) === to.charCodeAt(to.length - 1 - suffix)) suffix++;
  const delta = to.length - from.length;
  const map = (off: number): number | null => {
    const head = off < prefix;
    const tail = off >= from.length - suffix;
    if (head && tail) return delta === 0 ? off : null;
    return head ? off : tail ? off + delta : null;
  };
  const lines = (t: string): number[] => {
    const a = [0];
    for (let i = t.indexOf('\n'); i >= 0; i = t.indexOf('\n', i + 1)) a.push(i + 1);
    return a;
  };
  const a = lines(from);
  const b = lines(to);
  const off = (line: number, col: number): number => (a[line - 1] ?? from.length) + col - 1;
  const pos = (o: number): { line: number; col: number } => {
    let lo = 0;
    let hi = b.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (b[mid] <= o) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: o - b[lo] + 1 };
  };
  const spans: SourceSpan[] = [];
  for (const s of ix.spanList) {
    const start = map(off(s.startLine, s.startCol));
    const end = map(off(s.endLine, s.endCol) - 1); // last character of the element (the end is exclusive)
    if (start === null || end === null) continue;
    const p = pos(start);
    const q = pos(end);
    const next: SourceSpan = { uid: s.uid, startLine: p.line, startCol: p.col, endLine: q.line, endCol: q.col + 1 };
    if (s.tagEndLine !== undefined && s.tagEndCol !== undefined) {
      const tag = map(off(s.tagEndLine, s.tagEndCol) - 1);
      if (tag !== null) {
        const t = pos(tag);
        next.tagEndLine = t.line;
        next.tagEndCol = t.col + 1;
      }
    }
    spans.push(next);
  }
  return buildIndex([...ix.byUid.values()], spans);
}
