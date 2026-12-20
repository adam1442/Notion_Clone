import { isUnbalancedOpen, scan } from './csScan';

export interface EnterInput {
  text: string;
  /** Caret offset (no selection). */
  offset: number;
  /** One indentation level (`'    '`, `'  '` or `'\t'`) from the model's options (.editorconfig aware). */
  indent: string;
  eol: string;
}
/** Replace `[start, end)` of the document with `text`; `caret` is the absolute offset in the *new* document. */
export interface EnterEdit { start: number; end: number; text: string; caret: number }

/**
 * Rider-style Enter for C#. Only acts when the caret directly follows an unclosed-or-empty `{` of a type, namespace or code block:
 *   `class A {|`      →  `class A⏎{⏎    |⏎}`      (brace moves to its own line, missing `}` is added)
 *   `{|}`             →  `{⏎    |⏎}`
 *   `{|` (own line)   →  `{⏎    |⏎}`  (only if no matching `}` exists)
 * Anything else (initializers, lambdas, strings, comments, selections) returns null so the editor's default Enter runs.
 */
export function smartEnter({ text, offset, indent, eol }: EnterInput): EnterEdit | null {
  const ls = text.lastIndexOf('\n', offset - 1) + 1;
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
  if (top.kind !== 'type' && top.kind !== 'namespace' && top.kind !== 'block') return null;
  const baseIndent = /^[ \t]*/.exec(before)?.[0] ?? '';
  const header = trimmed.slice(0, -1).trimEnd();
  const open = header.trim() === '' ? `${baseIndent}{` : `${header}${eol}${baseIndent}{`;
  const inner = `${baseIndent}${indent}`;
  let tail = '';
  if (afterTrim.startsWith('}')) tail = `${eol}${baseIndent}}${afterTrim.slice(1)}`;
  else if (isUnbalancedOpen(text, braceAt)) tail = `${eol}${baseIndent}}`;
  const head = `${open}${eol}${inner}`;
  return { start: ls, end: le, text: head + tail, caret: ls + head.length };
}
