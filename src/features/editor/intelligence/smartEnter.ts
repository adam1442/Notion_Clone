import { isUnbalancedOpen, scan } from './csScan';

export interface EnterInput {
  text: string;
  /** Caret offset (no selection). */
  offset: number;
  /** One indentation level (`'    '`, `'  '` or `'\t'`) from the model's options (.editorconfig aware). */
  indent: string;
  eol: string;
  /** `allman` (default) moves the `{` to its own line; `keep` leaves it on the header line. */
  braceStyle?: 'allman' | 'keep';
}
/** Replace `[start, end)` of the document with `text`; `caret` is the absolute offset in the *new* document. */
export interface EnterEdit { start: number; end: number; text: string; caret: number }

const lineStart = (text: string, offset: number): number => text.lastIndexOf('\n', offset - 1) + 1;
export const indentAt = (text: string, offset: number): string => /^[ \t]*/.exec(text.slice(lineStart(text, offset), offset + 200))?.[0] ?? '';

/** Indentation the braces of a header belong to, even when the header is wrapped over several lines. */
function headerIndent(text: string, masked: string, braceAt: number, stmtStart: number, kind: string): string {
  const ls = lineStart(text, braceAt);
  let depth = 0;
  for (let i = braceAt - 1; i >= 0; i--) {
    if (masked[i] === ')') depth++;
    else if (masked[i] === '(') {
      // A `(` above the brace line that closes on it: the header is wrapped, use the indentation of its first line.
      if (depth > 0 && --depth === 0 && i < ls) return indentAt(text, i);
    } else if (depth === 0 && (masked[i] === ';' || masked[i] === '{' || masked[i] === '}')) break;
    if (i < ls && depth === 0) break;
  }
  const current = indentAt(text, braceAt);
  if (kind === 'type' || kind === 'namespace') {
    let first = stmtStart;
    while (first < braceAt && /\s/.test(masked[first])) first++;
    const stmt = indentAt(text, first);
    // `class A : B,\n    C {` and `where T : …` continuation lines.
    if (stmt.length < current.length && /^\s*(?::|,|where\b|[\w.<>]+\s*(?:,|\{))/.test(masked.slice(ls, braceAt + 1))) return stmt;
  }
  return current;
}

/**
 * Rider-style Enter after a `{` (C-like languages):
 *   `class A {|`      →  `class A⏎{⏎    |⏎}`      (brace moves to its own line, missing `}` is added)
 *   `} else {|}`      →  `}⏎else⏎{⏎    |⏎}`
 *   `{|}`             →  `{⏎    |⏎}`
 * Applies to type, namespace, code, lambda and initializer braces. Strings, comments and other positions return null so
 * the editor's default Enter runs.
 */
export function smartEnter({ text, offset, indent, eol, braceStyle = 'allman' }: EnterInput): EnterEdit | null {
  const ls = lineStart(text, offset);
  let le = text.indexOf('\n', offset);
  if (le < 0) le = text.length;
  if (le > ls && text[le - 1] === '\r') le--;
  const before = text.slice(ls, offset);
  const after = text.slice(offset, le);
  const trimmed = before.trimEnd();
  if (!trimmed.endsWith('{')) return null;
  const afterTrim = after.trim();
  if (afterTrim !== '' && !afterTrim.startsWith('}')) return null;
  const braceAt = ls + trimmed.length - 1;
  const s = scan(text, offset);
  const top = s.stack[s.stack.length - 1];
  if (s.state !== 'code' || !top || top.ch !== '{' || top.at !== braceAt) return null;
  const header = trimmed.slice(0, -1).trimEnd();
  const own = header.trim() === '';
  const stmt = scan(text, braceAt).stmtStart;
  const baseIndent = own ? (/^[ \t]*/.exec(before)?.[0] ?? '') : headerIndent(text, s.masked, braceAt, stmt, top.kind ?? 'block');
  let open: string;
  if (own) open = `${baseIndent}{`;
  else if (braceStyle === 'keep') open = trimmed;
  else {
    const split = /^([ \t]*)\}[ \t]*((?:else|catch|finally)\b.*)$/.exec(header);
    open = `${split ? `${split[1]}}${eol}${split[1]}${split[2]}` : header}${eol}${baseIndent}{`;
  }
  const inner = `${baseIndent}${indent}`;
  let tail = '';
  if (afterTrim.startsWith('}')) tail = `${eol}${baseIndent}}${afterTrim.slice(1)}`;
  else if (isUnbalancedOpen(text, braceAt)) tail = `${eol}${baseIndent}}`;
  const head = `${open}${eol}${inner}`;
  return { start: ls, end: le, text: head + tail, caret: ls + head.length };
}
