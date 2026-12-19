/** Pure text helpers for the MVVM refactorings (no Monaco, no React). */
export interface Edit { start: number; end: number; text: string }

export interface RefactorCtx {
  text: string;
  path: string;
  /** Project `<Nullable>` (or `#nullable enable` in the file). */
  nullable: boolean;
  implicitUsings: boolean;
  /** CommunityToolkit.Mvvm is referenced by the owning project. */
  toolkit: boolean;
  eol: string;
  /** One indentation unit (`\t` or spaces). */
  indent: string;
}

/** Applies non-overlapping edits (stable for equal starts: earlier entries first). */
export function applyEdits(text: string, edits: readonly Edit[]): string {
  const sorted = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.start - b.e.start || a.i - b.i);
  let out = '';
  let pos = 0;
  for (const { e } of sorted) {
    if (e.start < pos) throw new Error(`Overlapping edits at ${e.start}`);
    out += text.slice(pos, e.start) + e.text;
    pos = e.end;
  }
  return out + text.slice(pos);
}

export const detectEol = (t: string): string => (t.includes('\r\n') ? '\r\n' : '\n');
export function detectIndent(t: string): string {
  let tabs = 0;
  let spaces = 0;
  for (const m of t.slice(0, 40_000).matchAll(/^([ \t]+)\S/gm)) { if (m[1][0] === '\t') tabs++; else spaces++; }
  return tabs > spaces ? '\t' : '    ';
}
export const lineStartOf = (t: string, i: number): number => t.lastIndexOf('\n', i - 1) + 1;
export const indentOfLine = (t: string, i: number): string => /^[ \t]*/.exec(t.slice(lineStartOf(t, i), lineStartOf(t, i) + 200))?.[0] ?? '';
export const lowerFirst = (s: string): string => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Block authored with `\n` and one `\t` per level → real EOLs / indentation, prefixed by `base`. */
export function fmt(block: string, ctx: Pick<RefactorCtx, 'indent' | 'eol'>, base: string): string {
  return block.split('\n').map((l) => (l === '' ? '' : base + l.replace(/^\t+/, (m) => ctx.indent.repeat(m.length)))).join(ctx.eol);
}

/** Extends [start,end) to whole lines when only whitespace surrounds it on its lines. */
export function wholeLines(t: string, start: number, end: number): { start: number; end: number; whole: boolean } {
  const ls = lineStartOf(t, start);
  const nl = t.indexOf('\n', end);
  const lineEnd = nl < 0 ? t.length : nl + 1;
  if (t.slice(ls, start).trim() === '' && t.slice(end, nl < 0 ? t.length : nl).trim() === '') return { start: ls, end: lineEnd, whole: true };
  return { start, end, whole: false };
}

export const pluralize = (s: string): string => (/[^aeiou]y$/i.test(s) ? `${s.slice(0, -1)}ies` : /(?:s|x|z|ch|sh)$/i.test(s) ? `${s}es` : `${s}s`);
