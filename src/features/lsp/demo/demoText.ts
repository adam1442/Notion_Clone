// DEMO — heuristic. Text utilities shared by the demo language server (Web Worker). Not a C# parser.
export interface Pos {
  line: number;
  character: number;
}
export interface Rng {
  start: Pos;
  end: Pos;
}
export const WORD = /[\p{L}\p{N}_\u200c]/u;
export const IDENT = '[\\p{L}_][\\p{L}\\p{N}_\\u200c]*';

export function lineStarts(text: string): number[] {
  const s = [0];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
    if (c === 13 || c === 10) s.push(i + 1);
  }
  return s;
}
export function offsetAt(text: string, starts: number[], p: Pos): number {
  if (p.line >= starts.length) return text.length;
  const end = p.line + 1 < starts.length ? starts[p.line + 1] - 1 : text.length;
  return Math.min(starts[p.line] + p.character, Math.max(starts[p.line], end));
}
export function positionAt(starts: number[], offset: number): Pos {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo, character: offset - starts[lo] };
}
export const rangeOf = (starts: number[], from: number, to: number): Rng => ({ start: positionAt(starts, from), end: positionAt(starts, to) });

/** LSP content change applied to a string (full text when `range` is absent). */
export function applyChange(text: string, c: { range?: Rng; text: string }): string {
  if (!c.range) return c.text;
  const st = lineStarts(text);
  return text.slice(0, offsetAt(text, st, c.range.start)) + c.text + text.slice(offsetAt(text, st, c.range.end));
}

export function wordAt(text: string, offset: number): { word: string; start: number; end: number } | null {
  let s = offset;
  let e = offset;
  while (s > 0 && WORD.test(text[s - 1])) s--;
  while (e < text.length && WORD.test(text[e])) e++;
  return s === e || /^\d/.test(text[s]) ? null : { word: text.slice(s, e), start: s, end: e };
}

export interface Lexed {
  /** Same length as the source; comments and string/char contents are blanked (newlines kept). */
  masked: string;
  /** [start, end, verbatim] of string literals (including quotes). */
  strings: [number, number, boolean][];
}
export function lex(text: string): Lexed {
  const out = text.split('');
  const strings: [number, number, boolean][] = [];
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      let e = i;
      while (e < text.length && text[e] !== '\n' && text[e] !== '\r') e++;
      blank(i, e);
      i = e;
    } else if (c === '/' && n === '*') {
      const e = text.indexOf('*/', i + 2);
      const end = e < 0 ? text.length : e + 2;
      blank(i, end);
      i = end;
    } else if (c === '"' || ((c === '@' || c === '$') && (n === '"' || text[i + 2] === '"') && !/[\p{L}\p{N}_]/u.test(text[i - 1] ?? ''))) {
      const verbatim = text.slice(i, i + 3).includes('@');
      let j = i;
      while (text[j] !== '"') j++;
      const raw = text.startsWith('"""', j);
      j += raw ? 3 : 1;
      for (; j < text.length; j++) {
        if (raw) {
          if (text.startsWith('"""', j)) {
            j += 3;
            break;
          }
        } else if (verbatim) {
          if (text[j] === '"') {
            if (text[j + 1] === '"') j++;
            else {
              j++;
              break;
            }
          }
        } else if (text[j] === '\\') j++;
        else if (text[j] === '"') {
          j++;
          break;
        } else if (text[j] === '\n') break;
      }
      strings.push([i, j, verbatim]);
      blank(i + 1, Math.max(i + 1, j - 1));
      if (text.slice(i, i + 3).includes('$')) {
        // Interpolation holes `{expr}` are code: keep them visible to the analysis.
        for (let k = i + 1; k < j - 1; k++) {
          if (text[k] !== '{') continue;
          if (text[k + 1] === '{') {
            k++;
            continue;
          }
          let depth = 0;
          let e = k;
          for (; e < j - 1; e++) {
            if (text[e] === '{') depth++;
            else if (text[e] === '}' && --depth === 0) break;
          }
          for (let x = k; x <= e && x < j; x++) out[x] = text[x];
          k = e;
        }
      }
      i = j;
    } else if (c === "'" && !/[\p{L}\p{N}_]/u.test(text[i - 1] ?? '')) {
      let j = i + 1;
      if (text[j] === '\\') j++;
      j += 2;
      if (text[j - 1] === "'" || text[j] === "'") {
        if (text[j] === "'") j++;
        blank(i + 1, j - 1);
        i = j;
      } else i++;
    } else i++;
  }
  return { masked: out.join(''), strings };
}

export const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');
export const splitLines = (text: string): string[] => text.split(/\r\n|\r|\n/);
