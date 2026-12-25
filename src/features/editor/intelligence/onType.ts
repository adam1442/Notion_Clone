import { scan } from './csScan';

export interface LineEdit { startLine: number; endLine: number }

/**
 * Decides whether an on-type format request makes sense and which lines it may touch (1-based, inclusive).
 *  - `;` formats the statement that just ended (never inside `for (…;…)`, strings, comments or unbalanced `(`/`[`).
 *  - `}` formats the block that just closed.
 * Returns null → do not ask the server (keeps typing latency down and avoids reformatting broken code).
 */
export function onTypeScope(text: string, offset: number, ch: string, lineOf: (offset: number) => number): LineEdit | null {
  if (text[offset - 1] !== ch) return null;
  const s = scan(text, offset - 1);
  if (s.state !== 'code') return null;
  const top = s.stack[s.stack.length - 1];
  if (ch === ';') {
    if (top && top.ch !== '{') return null;
    let st = s.stmtStart;
    while (st < offset && /\s/.test(text[st])) st++; // the statement starts at its first token, not at the previous `{`/`;`
    return { startLine: lineOf(st), endLine: lineOf(offset) };
  }
  if (ch === '}') {
    if (!top || top.ch !== '{') return null;
    return { startLine: lineOf(top.at), endLine: lineOf(offset) };
  }
  return null;
}

export interface RangeEdit<T> { range: { startLineNumber: number; endLineNumber: number }; edit: T }

/**
 * Keeps only edits that lie inside the allowed lines — a server must not rewrite unrelated code on a keystroke.
 * With CRLF files Roslyn re-indents a line by replacing from the end of the *previous* line (line break + indentation);
 * `isBlank` lets such whitespace-only edits through.
 */
export function keepInScope<T extends { range: { startLineNumber: number; endLineNumber: number } }>(edits: T[], scope: LineEdit, isBlank?: (edit: T) => boolean): T[] {
  return edits.filter((e) => e.range.endLineNumber <= scope.endLine && (e.range.startLineNumber >= scope.startLine || (e.range.startLineNumber === scope.startLine - 1 && e.range.endLineNumber >= scope.startLine && !!isBlank?.(e))));
}
