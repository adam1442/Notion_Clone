import type { XNode, XmlScan } from './scan';

/** Formatting facts of a file, measured so that edits can imitate them. */
export interface FileFormat { eol: '\r\n' | '\n'; unit: string; bom: boolean }

export function detectEol(text: string): '\r\n' | '\n' {
  let crlf = 0;
  let lf = 0;
  for (let i = text.indexOf('\n'); i >= 0 && crlf + lf < 400; i = text.indexOf('\n', i + 1)) {
    if (text[i - 1] === '\r') crlf++; else lf++;
  }
  return crlf >= lf && crlf > 0 ? '\r\n' : '\n';
}

export const lineStart = (text: string, pos: number): number => text.lastIndexOf('\n', pos - 1) + 1;

/** Leading whitespace of the line containing `pos`. */
export function lineIndent(text: string, pos: number): string {
  const ls = lineStart(text, pos);
  const m = /^[ \t]*/.exec(text.slice(ls, pos + 1));
  return m ? m[0] : '';
}

/** Indent unit: the leading whitespace of the first child of the root element (default two spaces). */
export function detectUnit(text: string, scan: XmlScan): string {
  const first = scan.root?.children.find((c) => c.type === 'element');
  if (first) {
    const ind = lineIndent(text, first.start);
    const own = text.slice(lineStart(text, first.start), first.start);
    if (ind && own === ind) return ind;
  }
  return '  ';
}

export function detectFormat(text: string, scan: XmlScan): FileFormat {
  return { eol: detectEol(text), unit: detectUnit(text, scan), bom: text.charCodeAt(0) === 0xfeff };
}

/** True when the node is the only thing on its line(s). */
export function ownsLines(text: string, node: XNode): boolean {
  const ls = lineStart(text, node.start);
  if (text.slice(ls, node.start).trim() !== '') return false;
  let e = node.end;
  while (e < text.length && (text[e] === ' ' || text[e] === '\t')) e++;
  return e >= text.length || text[e] === '\n' || text[e] === '\r';
}

/** Range to delete so that no blank line is left behind. */
export function removalRange(text: string, node: XNode): [number, number] {
  if (!ownsLines(text, node)) return [node.start, node.end];
  let e = node.end;
  while (e < text.length && (text[e] === ' ' || text[e] === '\t')) e++;
  if (text[e] === '\r') e++;
  if (text[e] === '\n') e++;
  return [lineStart(text, node.start), e];
}

export interface TextEdit { start: number; end: number; text: string }

/** Applies non-overlapping edits (any order). */
export function applyTextEdits(text: string, edits: readonly TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** Smallest single replacement turning `a` into `b` (common prefix/suffix) — used to patch open Monaco models. */
export function diffRange(a: string, b: string): TextEdit | null {
  if (a === b) return null;
  let p = 0;
  const max = Math.min(a.length, b.length);
  while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let s = 0;
  while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  return { start: p, end: a.length - s, text: b.slice(p, b.length - s) };
}
