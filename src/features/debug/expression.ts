/** Tolerant, token-based expression extraction for data tips. Pure functions (unit-checkable in Node). */
export interface FoundExpression { expr: string; start: number; end: number }
const KEYWORDS = new Set(['abstract', 'as', 'async', 'await', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'throw', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'while', 'yield', 'null', 'true', 'false']);
const isId = (ch: string | undefined): boolean => !!ch && /[\p{L}\p{N}_]/u.test(ch);

/** State of the character at `col` within one line: code, string/char literal, or comment (single-line approximation). */
export function lexState(line: string, col: number): 'code' | 'string' | 'comment' {
  let i = 0;
  while (i < line.length && i <= col) {
    const c = line[i]; const n = line[i + 1];
    if (c === '/' && n === '/') return 'comment';
    if (c === '/' && n === '*') {
      const end = line.indexOf('*/', i + 2); const stop = end < 0 ? line.length : end + 2;
      if (col < stop) return 'comment';
      i = stop; continue;
    }
    if (c === '\'') {
      let k = i + 1; while (k < line.length && line[k] !== '\'') k += line[k] === '\\' ? 2 : 1;
      if (col <= k) return 'string';
      i = k + 1; continue;
    }
    if (c === '"' || c === '$' || c === '@') {
      let j = i; let verbatim = false; let interp = false;
      while (line[j] === '$' || line[j] === '@') { if (line[j] === '$') interp = true; else verbatim = true; j++; }
      if (line[j] !== '"' || j - i > 2) { i++; continue; }
      let k = j + 1;
      while (k < line.length) {
        const ch = line[k];
        if (verbatim ? ch === '"' && line[k + 1] === '"' : ch === '\\') { k += 2; continue; }
        if (ch === '"') break;
        if (interp && ch === '{') {
          if (line[k + 1] === '{') { k += 2; continue; }
          const close = line.indexOf('}', k + 1); const holeEnd = close < 0 ? line.length : close;
          if (col > k && col < holeEnd) return 'code';
          k = holeEnd + 1; continue;
        }
        k++;
      }
      if (col <= k) return 'string';
      i = k + 1; continue;
    }
    i++;
  }
  return 'code';
}

function matchBack(line: string, close: number): number {
  let depth = 0;
  for (let i = close; i >= 0; i--) { if (line[i] === ']') depth++; else if (line[i] === '[' && --depth === 0) return i; }
  return -1;
}
/**
 * Expression ending at the identifier under `col` (0-based): `a.b.c`, `a?.b`, `this.x`, `arr[i].p`. The chain stops at
 * (and refuses) method calls, keywords, literals and anything inside strings or comments — evaluating a call from a hover
 * could have side effects.
 */
export function extractExpression(line: string, col: number): FoundExpression | null {
  if (col < 0 || col >= line.length || !isId(line[col]) || lexState(line, col) !== 'code') return null;
  let s = col; while (s > 0 && isId(line[s - 1])) s--;
  let e = col + 1; while (e < line.length && isId(line[e])) e++;
  const word = line.slice(s, e);
  if (/^\p{N}/u.test(word) || (KEYWORDS.has(word))) return null;
  let after = e; while (line[after] === ' ') after++;
  if (line[after] === '(' || line[after] === '<' && /^<[\w.,\s?<>[\]]*>\s*\(/.test(line.slice(after))) return null;
  let start = s;
  while (line[start - 1] === '.') {
    let p = start - 1; if (line[p - 1] === '?') p--;
    let q = p;
    while (line[q - 1] === ']') { const open = matchBack(line, q - 1); if (open < 0 || /[()]/.test(line.slice(open, q))) return null; q = open; }
    if (line[q - 1] === ')') return null;
    let r = q; while (r > 0 && isId(line[r - 1])) r--;
    const head = line.slice(r, q);
    if (r === q || /^\p{N}/u.test(head) || (KEYWORDS.has(head))) return null;
    start = r;
  }
  return { expr: line.slice(start, e), start, end: e };
}
/** Word under the caret for "Add to Watches" (no side-effect restriction: the user asked for it). */
export function wordAt(line: string, col: number): string | null {
  const c = isId(line[col]) ? col : isId(line[col - 1]) ? col - 1 : -1; if (c < 0) return null;
  let s = c; while (s > 0 && isId(line[s - 1])) s--;
  let e = c + 1; while (e < line.length && isId(line[e])) e++;
  const w = line.slice(s, e); return /^\p{N}/u.test(w) ? null : w;
}
