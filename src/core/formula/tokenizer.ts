import { MAX_FORMULA_LENGTH, type FormulaDiagnostic } from './types';

export type TokenKind = 'num' | 'str' | 'ident' | 'op' | 'punct' | 'kw';

export interface Token {
  kind: TokenKind;
  text: string;
  /** Decoded value for numbers and strings. */
  value?: number | string;
  start: number;
  end: number;
}

export type LexResult = { ok: true; tokens: Token[] } | { ok: false; error: FormulaDiagnostic };

const KEYWORDS = new Set(['and', 'or', 'not', 'true', 'false', 'null']);
const WORD_START = /[\p{L}_]/u;
const WORD_PART = /[\p{L}\p{N}_]/u;
const DIGIT = /[0-9]/;

const err = (
  code: FormulaDiagnostic['code'],
  start: number,
  end: number,
  params: FormulaDiagnostic['params'] = {},
): LexResult => ({ ok: false, error: { code, params, start, end } });

/**
 * Converts source to tokens. Strings accept `"` or `'` with backslash escapes. Persian digits in
 * numbers are NOT accepted on purpose: the editor normalises input digits before parsing, so the
 * language itself stays unambiguous.
 */
export function tokenize(source: string): LexResult {
  if (source.length > MAX_FORMULA_LENGTH) return err('tooLong', 0, source.length, { max: MAX_FORMULA_LENGTH });
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source.charAt(i);
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const start = i;
    if (DIGIT.test(ch) || (ch === '.' && DIGIT.test(source.charAt(i + 1)))) {
      while (DIGIT.test(source.charAt(i))) i += 1;
      if (source.charAt(i) === '.') {
        i += 1;
        while (DIGIT.test(source.charAt(i))) i += 1;
      }
      if (/[eE]/.test(source.charAt(i))) {
        let j = i + 1;
        if (/[+-]/.test(source.charAt(j))) j += 1;
        if (DIGIT.test(source.charAt(j))) {
          while (DIGIT.test(source.charAt(j))) j += 1;
          i = j;
        }
      }
      const text = source.slice(start, i);
      const value = Number(text);
      if (!Number.isFinite(value)) return err('badNumber', start, i, { text });
      tokens.push({ kind: 'num', text, value, start, end: i });
      continue;
    }
    if (ch === '"' || ch === "'") {
      let out = '';
      i += 1;
      let closed = false;
      while (i < source.length) {
        const c = source.charAt(i);
        if (c === '\\' && i + 1 < source.length) {
          const next = source.charAt(i + 1);
          out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
          continue;
        }
        if (c === ch) {
          closed = true;
          i += 1;
          break;
        }
        out += c;
        i += 1;
      }
      if (!closed) return err('unterminatedString', start, source.length);
      tokens.push({ kind: 'str', text: source.slice(start, i), value: out, start, end: i });
      continue;
    }
    if (WORD_START.test(ch)) {
      while (i < source.length && WORD_PART.test(source.charAt(i))) i += 1;
      const text = source.slice(start, i);
      tokens.push({ kind: KEYWORDS.has(text) ? 'kw' : 'ident', text, start, end: i });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      tokens.push({ kind: 'op', text: two, start, end: i + 2 });
      i += 2;
      continue;
    }
    if ('+-*/%^<>!'.includes(ch)) {
      tokens.push({ kind: 'op', text: ch, start, end: i + 1 });
      i += 1;
      continue;
    }
    if ('(),[]'.includes(ch)) {
      tokens.push({ kind: 'punct', text: ch, start, end: i + 1 });
      i += 1;
      continue;
    }
    return err('unexpectedChar', start, start + 1, { char: ch });
  }
  return { ok: true, tokens };
}
