/**
 * Tolerant C# tokenizer. It never throws and always terminates. Comments, preprocessor lines, numbers and every kind of
 * string/char literal (regular, verbatim, interpolated with nested quotes, raw `"""`) are reduced to a single `LIT` token or
 * skipped, so brace matching in the declaration parser can never be fooled by text inside literals.
 */
import { detachString } from '@/core/strings';

export const K_ID = 0;
export const K_PUNCT = 1;
export const K_LIT = 2;

export interface Tok {
  k: number;
  s: number;
  e: number;
  /** Identifier text (without a leading `@`), punctuation, or '' for literals. */
  t: string;
  /** Concatenated `///` lines directly above this token. */
  doc?: string;
}

const pool = new Map<string, string>();
/** Interned identifier strings keep the index compact (the same names repeat thousands of times). */
export function intern(s: string): string {
  const hit = pool.get(s);
  if (hit !== undefined) return hit;
  if (pool.size > 60_000) pool.clear();
  const own = detachString(s);
  pool.set(own, own);
  return own;
}

const UNI_START = /[\p{L}\p{Nl}]/u;
const UNI_PART = /[\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}\p{Cf}]/u;

export function isIdStart(c: number): boolean {
  if (c < 128) return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
  if (c >= 0xd800 && c <= 0xdfff) return true;
  return UNI_START.test(String.fromCharCode(c));
}

export function isIdPart(c: number): boolean {
  if (c < 128) return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || (c >= 48 && c <= 57);
  if (c >= 0xd800 && c <= 0xdfff) return true;
  return UNI_PART.test(String.fromCharCode(c));
}

/** End offset (exclusive) of the interpolation hole that starts right after a `{` at `i`. */
function skipHole(src: string, i: number): number {
  let depth = 1;
  const n = src.length;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 123) depth++;
    else if (c === 125) {
      depth--;
      if (depth === 0) return i + 1;
    } else if (c === 34 || c === 36 || c === 64) {
      const e = skipString(src, i);
      if (e > i) {
        i = e;
        continue;
      }
    } else if (c === 39) {
      i = skipChar(src, i);
      continue;
    }
    i++;
  }
  return n;
}

function skipChar(src: string, i: number): number {
  const n = src.length;
  let j = i + 1;
  if (src.charCodeAt(j) === 92) j += 2;
  else j += src.charCodeAt(j) >= 0xd800 && src.charCodeAt(j) <= 0xdbff ? 2 : 1;
  // \u1234 / \x41 forms
  while (j < n && j < i + 12 && src.charCodeAt(j) !== 39 && src.charCodeAt(j) !== 10) j++;
  return src.charCodeAt(j) === 39 ? j + 1 : i + 1;
}

/** If a string literal starts at `i` (`"`, `$"`, `@"`, `$@"`, `@$"`, `"""`, `$$"""`) returns its end, otherwise `i`. */
export function skipString(src: string, i: number): number {
  const n = src.length;
  let j = i;
  let dollars = 0;
  let verbatim = false;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (c === 36) dollars++;
    else if (c === 64) verbatim = true;
    else break;
    j++;
  }
  if (src.charCodeAt(j) !== 34) return i;
  let q = 0;
  while (src.charCodeAt(j + q) === 34) q++;
  if (q >= 3) {
    // raw string: ends at the same number of quotes
    const close = '"'.repeat(q);
    const e = src.indexOf(close, j + q);
    if (e < 0) return n;
    let end = e + q;
    while (src.charCodeAt(end) === 34) end++;
    return end;
  }
  j++;
  const interp = dollars > 0;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (c === 34) {
      if (verbatim && src.charCodeAt(j + 1) === 34) {
        j += 2;
        continue;
      }
      return j + 1;
    }
    if (c === 92 && !verbatim) {
      j += 2;
      continue;
    }
    if (c === 10 && !verbatim && !interp) return j; // unterminated: recover at the line end
    if (interp && c === 123) {
      if (src.charCodeAt(j + 1) === 123) {
        j += 2;
        continue;
      }
      j = skipHole(src, j + 1);
      continue;
    }
    j++;
  }
  return n;
}

function skipNumber(src: string, i: number): number {
  const n = src.length;
  let j = i;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (isIdPart(c)) {
      j++;
      if ((c === 101 || c === 69) && (src.charCodeAt(j) === 43 || src.charCodeAt(j) === 45) && src.charCodeAt(i + 1) !== 120) j++;
    } else if (c === 46 && src.charCodeAt(j + 1) >= 48 && src.charCodeAt(j + 1) <= 57) j++;
    else break;
  }
  return j;
}

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const n = src.length;
  let i = 0;
  let doc: string[] | null = null;
  let lineStart = true;
  const push = (k: number, s: number, e: number, t: string): void => {
    const tok: Tok = { k, s, e, t };
    if (doc) {
      tok.doc = doc.join('\n');
      doc = null;
    }
    out.push(tok);
    lineStart = false;
  };
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 10) {
      lineStart = true;
      i++;
      continue;
    }
    if (c === 32 || c === 9 || c === 13 || c === 0xfeff || c === 0xa0 || c === 12 || c === 11) {
      i++;
      continue;
    }
    if (c === 47) {
      const d = src.charCodeAt(i + 1);
      if (d === 47) {
        let j = src.indexOf('\n', i);
        if (j < 0) j = n;
        if (src.charCodeAt(i + 2) === 47 && src.charCodeAt(i + 3) !== 47) (doc ??= []).push(detachString(src.slice(i + 3, j)));
        i = j;
        continue;
      }
      if (d === 42) {
        const j = src.indexOf('*/', i + 2);
        i = j < 0 ? n : j + 2;
        continue;
      }
    }
    if (c === 35 && lineStart) {
      const j = src.indexOf('\n', i);
      i = j < 0 ? n : j;
      continue;
    }
    if (c === 34 || c === 36 || c === 64) {
      const e = skipString(src, i);
      if (e > i) {
        push(K_LIT, i, e, '');
        i = e;
        continue;
      }
      if (c === 64 && isIdStart(src.charCodeAt(i + 1))) {
        let j = i + 1;
        while (j < n && isIdPart(src.charCodeAt(j))) j++;
        push(K_ID, i, j, intern(src.slice(i + 1, j)));
        i = j;
        continue;
      }
      push(K_PUNCT, i, i + 1, src[i]);
      i++;
      continue;
    }
    if (c === 39) {
      const e = skipChar(src, i);
      if (e > i + 1) {
        push(K_LIT, i, e, '');
        i = e;
        continue;
      }
    }
    if (c >= 48 && c <= 57) {
      const e = skipNumber(src, i);
      push(K_LIT, i, e, '');
      i = e;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdPart(src.charCodeAt(j))) j++;
      push(K_ID, i, j, intern(src.slice(i, j)));
      i = j;
      continue;
    }
    if (c === 61 && src.charCodeAt(i + 1) === 62) {
      push(K_PUNCT, i, i + 2, '=>');
      i += 2;
      continue;
    }
    push(K_PUNCT, i, i + 1, src[i]);
    i++;
  }
  return out;
}
