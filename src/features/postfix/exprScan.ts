/**
 * Tolerant backwards scan: given the offset of the `.` the user just typed, find where the expression to its left starts.
 * Handles identifiers (Unicode, so Persian names work), member chains, `?.`, calls with balanced parentheses and generic
 * arguments (`a.b<C>(d)[e]`), indexers, `!`, literals (string / char / number), parenthesized expressions, `this` / `base`,
 * `new X(...)` and `await x`, and chains continued on following lines (`items\n  .Where(..)\n  .`).
 * Comments inside the argument lists are not skipped (documented limitation). Scans at most MAX characters.
 */
export interface ScanResult { start: number; end: number; text: string }

const MAX = 4000;
const ID = /[\p{L}\p{N}_@]/u;
const WS = /\s/;
const isId = (ch: string | undefined): boolean => ch !== undefined && ID.test(ch);
const CONTROL = new Set(['if', 'while', 'for', 'foreach', 'switch', 'lock', 'using', 'catch', 'when', 'fixed', 'return', 'throw', 'in', 'is', 'as', 'and', 'or', 'not', 'yield', 'case', 'await', 'new', 'else', 'do', 'out', 'ref']);

const skipWs = (t: string, i: number, lo: number): number => { while (i > lo && WS.test(t[i - 1])) i--; return i; };
const identStart = (t: string, i: number, lo: number): number => { while (i > lo && isId(t[i - 1])) i--; return i; };

const escaped = (t: string, i: number): boolean => { let n = 0; while (t[i - 1 - n] === '\\') n++; return n % 2 === 1; };

/** `q` is the closing quote; returns the index of the opening quote or -1. Doubled quotes (verbatim strings) are skipped as pairs. */
function skipStrBack(t: string, q: number, lo: number): number {
  let pair = false;
  for (let j = q - 1; j >= lo; j--) {
    if (t[j] === '"' && !escaped(t, j)) {
      if (t[j - 1] === '@' || (t[j - 1] === '$' && t[j - 2] !== '@' && !pair)) return j;
      if (t[j - 1] === '"' && j - 1 >= lo) { pair = true; j--; continue; }
      return j;
    }
    if (t[j] === '\n' && !pair) return -1;
  }
  return -1;
}

function charBack(t: string, q: number): number {
  for (const d of [2, 3, 7]) {
    const j = q - d;
    if (j >= 0 && t[j] === "'" && /^(?:[^'\\\n]|\\.|\\u[0-9a-fA-F]{4}|\\x[0-9a-fA-F]{1,4})$/.test(t.slice(j + 1, q))) return j;
  }
  return -1;
}

function matchBack(t: string, close: number, lo: number): number {
  const cc = t[close];
  const oc = cc === ')' ? '(' : cc === ']' ? '[' : '{';
  let depth = 0;
  for (let i = close; i >= lo; i--) {
    const c = t[i];
    if (c === '"') { const j = skipStrBack(t, i, lo); if (j >= 0) { i = j; continue; } }
    else if (c === "'") { const j = charBack(t, i); if (j >= 0) { i = j; continue; } }
    if (c === cc) depth++;
    else if (c === oc && --depth === 0) return i;
  }
  return -1;
}

/** `gt` is a `>`; returns the matching `<` when everything in between can be generic arguments, else -1. */
function genericBack(t: string, gt: number, lo: number): number {
  let depth = 0;
  for (let i = gt; i >= lo && gt - i < 300; i--) {
    const c = t[i];
    if (c === '>') { if (t[i - 1] === '=' || t[i - 1] === '-') return -1; depth++; }
    else if (c === '<') { if (--depth === 0) return i; }
    else if (!(isId(c) || c === ',' || c === '.' || c === ' ' || c === '?' || c === '[' || c === ']' || c === ':')) return -1;
  }
  return -1;
}

export function scanExpression(text: string, dot: number): ScanResult | null {
  if (text[dot] !== '.' || text[dot - 1] === '?') return null;
  const lo = Math.max(0, dot - MAX);
  let i = skipWs(text, dot, lo);
  if (i <= lo) return null;
  const end = i;
  let start = i;
  for (;;) {
    if (text[i - 1] === '!' && /[\p{L}\p{N}_)\]]/u.test(text[i - 2] ?? '')) i--;
    const ch = text[i - 1];
    let next: number;
    if (ch === ')') {
      const open = matchBack(text, i - 1, lo);
      if (open < 0) return null;
      next = open;
      let k = open;
      if (text[k - 1] === '>') { const lt = genericBack(text, k - 1, lo); if (lt >= 0) k = lt; }
      if (isId(text[k - 1])) { const s = identStart(text, k, lo); if (!CONTROL.has(text.slice(s, k))) next = s; }
      else if (text[open - 1] === ')' || text[open - 1] === ']') { start = open; i = open; continue; } // call result invoked: M(a)(b)
    } else if (ch === ']') {
      const open = matchBack(text, i - 1, lo);
      if (open < 0) return null;
      next = open;
      if (text[next - 1] === '?') next--;
      const p = text[next - 1];
      const bound = isId(p) || p === ')' || p === ']' || (p === '>' && genericBack(text, next - 1, lo) >= 0);
      if (bound) { start = next; i = next; continue; }
    } else if (ch === '>') {
      const lt = genericBack(text, i - 1, lo);
      if (lt < 0 || !isId(text[lt - 1])) return null;
      next = identStart(text, lt, lo);
    } else if (ch === '"') {
      const j = skipStrBack(text, i - 1, lo);
      if (j < 0) return null;
      next = j;
      while (text[next - 1] === '$' || text[next - 1] === '@') next--;
    } else if (ch === "'") {
      const j = charBack(text, i - 1);
      if (j < 0) return null;
      next = j;
    } else if (isId(ch)) next = identStart(text, i, lo);
    else return null;
    start = next;
    i = next;
    if (text[i - 1] === '.' && text[i - 2] !== '.') {
      i--;
      if (text[i - 1] === '?') i--;
      i = skipWs(text, i, lo);
      if (i <= lo) return null;
      continue;
    }
    break;
  }
  // `await x` / `new X(...)` prefixes.
  for (;;) {
    const j = skipWs(text, start, lo);
    if (j === start || j <= lo) break;
    const w = identStart(text, j, lo);
    const word = text.slice(w, j);
    if (word === 'await' || word === 'new') start = w; else break;
  }
  return { start, end, text: text.slice(start, end) };
}
