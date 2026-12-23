// Token model shared by the lexer, the preprocessor and the parser.
import type { ExpansionOrigin } from './source';

export type TokenKind =
  | 'identifier'
  | 'keyword'
  | 'int'
  | 'float'
  | 'bool'
  | 'punct'
  | 'string' // only inside preprocessor directives (`#include "x"`, `#line 1 "f"`)
  | 'directive'
  | 'error'
  | 'eof';

export type TriviaKind = 'whitespace' | 'newline' | 'lineComment' | 'blockComment' | 'continuation';

export interface Trivia {
  readonly kind: TriviaKind;
  readonly text: string;
  readonly start: number;
}

/**
 * One lexical token. Whitespace and comments in front of it are kept verbatim in `leading`, so
 * `tokens.map(t => t.leading + t.text).join('') === source` — the formatter and doc-comment extraction rely on it.
 *
 * Tokens are mutable only in the fields the pipeline owns (`kind`/`category` are rewritten once, by the keyword
 * classification pass at the end of preprocessing).
 */
export class Token {
  kind: TokenKind;
  text: string;
  start: number;
  end: number;
  fileId: number;
  /** Raw trivia (whitespace/comments/newlines/line continuations) directly before the token. */
  leading: string;
  /** Offset of the first character of `leading`. */
  leadingStart: number;
  /** Numeric value of int/float literals (`bigint` when it exceeds 2^53). */
  value: number | bigint | null = null;
  /** Literal suffix exactly as written, e.g. `u`, `f`, `lf`, `UL`, `hf`. */
  suffix = '';
  /** Keyword category, see `keywords.ts` (`''` for non-keywords). */
  category = '';
  /** Set when the token is produced by a macro expansion. */
  origin: ExpansionOrigin | null = null;
  /** The token names a macro that is currently being expanded and must not be expanded again. */
  noExpand = false;
  /** For `directive` tokens: the tokens after `#` (children[0] is the directive name). */
  children: Token[] | null = null;
  /** For `directive` tokens: the directive name without `#`, or `''` for a null directive. */
  directiveName = '';

  constructor(kind: TokenKind, text: string, start: number, end: number, fileId: number, leading: string, leadingStart: number) {
    this.kind = kind;
    this.text = text;
    this.start = start;
    this.end = end;
    this.fileId = fileId;
    this.leading = leading;
    this.leadingStart = leadingStart;
  }

  is(text: string): boolean {
    return this.text === text && (this.kind === 'punct' || this.kind === 'keyword' || this.kind === 'identifier');
  }

  isPunct(text: string): boolean {
    return this.kind === 'punct' && this.text === text;
  }

  isWord(): boolean {
    return this.kind === 'identifier' || this.kind === 'keyword';
  }

  /** True when a line break separates this token from the previous one. */
  startsLine(): boolean {
    return this.leading.includes('\n') || this.leading.includes('\r');
  }

  clone(): Token {
    const copy = new Token(this.kind, this.text, this.start, this.end, this.fileId, this.leading, this.leadingStart);
    copy.value = this.value;
    copy.suffix = this.suffix;
    copy.category = this.category;
    copy.origin = this.origin;
    copy.noExpand = this.noExpand;
    copy.children = this.children;
    copy.directiveName = this.directiveName;
    return copy;
  }
}

/** Reassembles the exact source text (the lexer's round-trip guarantee). */
export function printTokens(tokens: readonly Token[]): string {
  let out = '';
  for (const token of tokens) {
    out += token.leading;
    out += token.text;
  }
  return out;
}

/** Splits raw trivia text into structured pieces (lazy: only the formatter / doc comments need it). */
export function splitTrivia(raw: string, startOffset: number): Trivia[] {
  const result: Trivia[] = [];
  let index = 0;
  while (index < raw.length) {
    const code = raw.charCodeAt(index);
    const start = index;
    if (code === 10 || code === 13) {
      index += code === 13 && raw.charCodeAt(index + 1) === 10 ? 2 : 1;
      result.push({ kind: 'newline', text: raw.slice(start, index), start: startOffset + start });
    } else if (code === 92) {
      index++;
      if (raw.charCodeAt(index) === 13 && raw.charCodeAt(index + 1) === 10) {
        index += 2;
      } else if (raw.charCodeAt(index) === 10 || raw.charCodeAt(index) === 13) {
        index++;
      }
      result.push({ kind: 'continuation', text: raw.slice(start, index), start: startOffset + start });
    } else if (code === 47 && raw.charCodeAt(index + 1) === 47) {
      index += 2;
      while (index < raw.length) {
        const c = raw.charCodeAt(index);
        if (c === 92 && (raw.charCodeAt(index + 1) === 10 || raw.charCodeAt(index + 1) === 13)) {
          index += raw.charCodeAt(index + 1) === 13 && raw.charCodeAt(index + 2) === 10 ? 3 : 2;
          continue;
        }
        if (c === 10 || c === 13) {
          break;
        }
        index++;
      }
      result.push({ kind: 'lineComment', text: raw.slice(start, index), start: startOffset + start });
    } else if (code === 47 && raw.charCodeAt(index + 1) === 42) {
      const close = raw.indexOf('*/', index + 2);
      index = close < 0 ? raw.length : close + 2;
      result.push({ kind: 'blockComment', text: raw.slice(start, index), start: startOffset + start });
    } else {
      while (index < raw.length) {
        const c = raw.charCodeAt(index);
        if (c === 10 || c === 13 || c === 92 || c === 47) {
          break;
        }
        index++;
      }
      if (index === start) {
        index++;
      }
      result.push({ kind: 'whitespace', text: raw.slice(start, index), start: startOffset + start });
    }
  }
  return result;
}
