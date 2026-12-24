// GLSL lexer. Never throws; every problem becomes an `error` token plus a diagnostic.
// Whitespace and comments are kept as `leading` trivia of the following token, directive lines become one
// `directive` token whose `children` are the tokens after the `#`.
import { Codes, DiagnosticBag } from './diagnostics';
import type { Diagnostic } from './diagnostics';
import { KEYWORDS, keywordStatus } from './keywords';
import { Token } from './tokens';
import { SourceText } from './source';
import type { ShaderTarget } from './targets';

export interface LexOptions {
  fileId?: number;
  /**
   * How to classify words: a target (version-aware), `'all'` (default: every table entry is a keyword, as in
   * GLSL 4.60 with all extensions) or `'none'` (every word is an identifier; the preprocessor classifies later).
   */
  classify?: ShaderTarget | 'all' | 'none';
}

export interface LexResult {
  tokens: Token[];
  diagnostics: Diagnostic[];
}

const PUNCT3 = new Set(['<<=', '>>=']);
const PUNCT2 = new Set(['++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '^^', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '##']);
const PUNCT1 = '+-*/%<>=!~&|^?:;,.()[]{}#';

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
  return isDigit(code) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70);
}

function isIdentStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentPart(code: number): boolean {
  return isIdentStart(code) || isDigit(code);
}

const INT_SUFFIXES = new Set(['', 'u', 'U', 'l', 'L', 'ul', 'UL']);
const FLOAT_SUFFIXES = new Set(['', 'f', 'F', 'lf', 'LF', 'hf', 'HF']);
const MAX_UINT32 = 0xffffffffn;
const MAX_UINT64 = 0xffffffffffffffffn;

class Lexer {
  private pos = 0;
  private readonly length: number;
  private readonly bag = new DiagnosticBag();
  private silent = false;
  private atLineStart = true;

  constructor(
    private readonly text: string,
    private readonly fileId: number,
    private readonly classify: ShaderTarget | 'all' | 'none',
  ) {
    this.length = text.length;
  }

  run(): LexResult {
    const tokens: Token[] = [];
    for (;;) {
      const triviaStart = this.pos;
      this.skipTrivia(false);
      const leading = this.text.slice(triviaStart, this.pos);
      if (this.pos >= this.length) {
        tokens.push(new Token('eof', '', this.length, this.length, this.fileId, leading, triviaStart));
        break;
      }
      if (this.text.charCodeAt(this.pos) === 35 && this.atLineStart) {
        tokens.push(this.lexDirective(leading, triviaStart));
      } else {
        tokens.push(this.lexToken(leading, triviaStart));
      }
      this.atLineStart = false;
    }
    return { tokens, diagnostics: this.bag.items };
  }

  private report(code: string, message: string, start: number, end: number, severity: 'error' | 'warning' = 'error'): void {
    if (!this.silent) {
      this.bag.add(code, severity, message, this.fileId, { start, end });
    }
  }

  /** Skips whitespace, comments, line continuations (and, outside directives, newlines). */
  private skipTrivia(inDirective: boolean): void {
    const text = this.text;
    while (this.pos < this.length) {
      const code = text.charCodeAt(this.pos);
      if (code === 32 || code === 9 || code === 11 || code === 12 || code === 0xfeff) {
        this.pos++;
      } else if (code === 10 || code === 13) {
        if (inDirective) {
          return;
        }
        this.pos += code === 13 && text.charCodeAt(this.pos + 1) === 10 ? 2 : 1;
        this.atLineStart = true;
      } else if (code === 92) {
        const next = text.charCodeAt(this.pos + 1);
        if (next === 10) {
          this.pos += 2;
        } else if (next === 13) {
          this.pos += text.charCodeAt(this.pos + 2) === 10 ? 3 : 2;
        } else {
          return;
        }
      } else if (code === 47) {
        const next = text.charCodeAt(this.pos + 1);
        if (next === 47) {
          this.skipLineComment();
        } else if (next === 42) {
          const close = text.indexOf('*/', this.pos + 2);
          if (close < 0) {
            const wasSilent = this.silent;
            this.silent = false;
            this.report(Codes.UnterminatedComment, 'Unterminated /* comment', this.pos, this.pos + 2);
            this.silent = wasSilent;
            this.pos = this.length;
          } else {
            this.pos = close + 2;
          }
        } else {
          return;
        }
      } else {
        return;
      }
    }
  }

  private skipLineComment(): void {
    const text = this.text;
    this.pos += 2;
    while (this.pos < this.length) {
      const code = text.charCodeAt(this.pos);
      if (code === 92) {
        const next = text.charCodeAt(this.pos + 1);
        if (next === 10) {
          this.pos += 2;
          continue;
        }
        if (next === 13) {
          this.pos += text.charCodeAt(this.pos + 2) === 10 ? 3 : 2;
          continue;
        }
      }
      if (code === 10 || code === 13) {
        return;
      }
      this.pos++;
    }
  }

  private lexDirective(leading: string, triviaStart: number): Token {
    const start = this.pos;
    let lastEnd = start + 1;
    this.pos++;
    const children: Token[] = [];
    const wasSilent = this.silent;
    this.silent = true;
    for (;;) {
      const childTriviaStart = this.pos;
      this.skipTrivia(true);
      if (this.pos >= this.length) {
        break;
      }
      const code = this.text.charCodeAt(this.pos);
      if (code === 10 || code === 13) {
        break;
      }
      const childLeading = this.text.slice(childTriviaStart, this.pos);
      const child = this.lexToken(childLeading, childTriviaStart, true);
      children.push(child);
      lastEnd = child.end;
    }
    this.silent = wasSilent;
    this.pos = lastEnd;
    const directive = new Token('directive', this.text.slice(start, lastEnd), start, lastEnd, this.fileId, leading, triviaStart);
    directive.children = children;
    const first = children[0];
    directive.directiveName = first && first.isWord() ? first.text : '';
    return directive;
  }

  private lexToken(leading: string, triviaStart: number, inDirective = false): Token {
    const text = this.text;
    const start = this.pos;
    const code = text.charCodeAt(start);
    if (isIdentStart(code)) {
      return this.lexWord(leading, triviaStart, inDirective);
    }
    if (isDigit(code) || (code === 46 && isDigit(text.charCodeAt(start + 1)))) {
      return this.lexNumber(leading, triviaStart);
    }
    if (inDirective && code === 34) {
      let end = start + 1;
      while (end < this.length && text.charCodeAt(end) !== 34 && text.charCodeAt(end) !== 10 && text.charCodeAt(end) !== 13) {
        end++;
      }
      if (text.charCodeAt(end) === 34) {
        end++;
      }
      this.pos = end;
      return new Token('string', text.slice(start, end), start, end, this.fileId, leading, triviaStart);
    }
    const three = text.slice(start, start + 3);
    if (PUNCT3.has(three)) {
      this.pos += 3;
      return new Token('punct', three, start, start + 3, this.fileId, leading, triviaStart);
    }
    const two = three.slice(0, 2);
    if (PUNCT2.has(two)) {
      this.pos += 2;
      return new Token('punct', two, start, start + 2, this.fileId, leading, triviaStart);
    }
    if (PUNCT1.includes(text[start])) {
      this.pos++;
      return new Token('punct', text[start], start, start + 1, this.fileId, leading, triviaStart);
    }
    // Unknown character: consume one whole code point so a surrogate pair is never split.
    const point = text.codePointAt(start) ?? code;
    const width = point > 0xffff ? 2 : 1;
    this.pos += width;
    const shown = String.fromCodePoint(point);
    const hex = point.toString(16).toUpperCase().padStart(4, '0');
    this.report(Codes.UnexpectedCharacter, `Unexpected character '${shown}' (U+${hex})`, start, start + width);
    return new Token('error', shown, start, start + width, this.fileId, leading, triviaStart);
  }

  private lexWord(leading: string, triviaStart: number, inDirective: boolean): Token {
    const start = this.pos;
    let end = start + 1;
    while (end < this.length && isIdentPart(this.text.charCodeAt(end))) {
      end++;
    }
    this.pos = end;
    const word = this.text.slice(start, end);
    if (word === 'true' || word === 'false') {
      const token = new Token('bool', word, start, end, this.fileId, leading, triviaStart);
      token.value = word === 'true' ? 1 : 0;
      return token;
    }
    const token = new Token('identifier', word, start, end, this.fileId, leading, triviaStart);
    if (!inDirective && this.classify !== 'none') {
      if (this.classify === 'all') {
        // Every table word is a keyword; the extension that gates it is unknown at lex time.
        const info = KEYWORDS.get(word);
        if (info) {
          token.kind = 'keyword';
          token.category = info.category;
        }
      } else {
        classifyToken(token, this.classify);
      }
    }
    return token;
  }

  private lexNumber(leading: string, triviaStart: number): Token {
    const text = this.text;
    const start = this.pos;
    let index = start;
    let isFloat = false;
    let radix = 10;
    let problem: string | null = null;
    if (text.charCodeAt(index) === 48 && (text.charCodeAt(index + 1) === 120 || text.charCodeAt(index + 1) === 88)) {
      radix = 16;
      index += 2;
      const digitsStart = index;
      while (index < this.length && isHexDigit(text.charCodeAt(index))) {
        index++;
      }
      if (index === digitsStart) {
        problem = 'Hexadecimal literal needs at least one digit';
      }
    } else {
      while (index < this.length && isDigit(text.charCodeAt(index))) {
        index++;
      }
      if (text.charCodeAt(index) === 46) {
        isFloat = true;
        index++;
        while (index < this.length && isDigit(text.charCodeAt(index))) {
          index++;
        }
      }
      const exponent = text.charCodeAt(index);
      if (exponent === 101 || exponent === 69) {
        let probe = index + 1;
        if (text.charCodeAt(probe) === 43 || text.charCodeAt(probe) === 45) {
          probe++;
        }
        if (isDigit(text.charCodeAt(probe))) {
          isFloat = true;
          index = probe;
          while (index < this.length && isDigit(text.charCodeAt(index))) {
            index++;
          }
        } else {
          problem = 'Exponent has no digits';
          index = probe;
        }
      }
    }
    const bodyEnd = index;
    while (index < this.length && isIdentPart(text.charCodeAt(index))) {
      index++;
    }
    const suffix = text.slice(bodyEnd, index);
    const body = text.slice(start, bodyEnd);
    this.pos = index;
    const token = new Token(isFloat ? 'float' : 'int', text.slice(start, index), start, index, this.fileId, leading, triviaStart);
    token.suffix = suffix;
    if (problem === null) {
      const suffixes = isFloat ? FLOAT_SUFFIXES : INT_SUFFIXES;
      if (!suffixes.has(suffix)) {
        problem = `Invalid suffix '${suffix}' on ${isFloat ? 'floating-point' : 'integer'} literal`;
      }
    }
    if (problem === null && !isFloat) {
      if (radix === 10 && body.length > 1 && body.charCodeAt(0) === 48) {
        radix = 8;
        if (/[89]/.test(body)) {
          problem = 'Invalid digit in octal literal';
        }
      }
    }
    if (problem !== null) {
      token.kind = 'error';
      this.report(Codes.MalformedNumber, `Malformed number '${token.text}': ${problem}`, start, index);
      return token;
    }
    if (isFloat) {
      token.value = Number.parseFloat(body);
      return token;
    }
    this.assignIntegerValue(token, body, radix, suffix);
    return token;
  }

  private assignIntegerValue(token: Token, body: string, radix: number, suffix: string): void {
    let big: bigint;
    try {
      if (radix === 16) {
        big = BigInt(body);
      } else if (radix === 8) {
        big = BigInt(`0o${body.slice(1)}`);
      } else {
        big = BigInt(body);
      }
    } catch {
      big = 0n;
    }
    const isLong = suffix.toLowerCase().includes('l');
    const limit = isLong ? MAX_UINT64 : MAX_UINT32;
    if (big > limit) {
      this.report(Codes.IntegerTooLarge, `Integer literal '${token.text}' is too large for ${isLong ? '64' : '32'} bits`, token.start, token.end);
    }
    token.value = big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big;
  }
}

/**
 * Turns an identifier token into a keyword token (or leaves it) according to `target`.
 * With `'all'`-style classification the extension-gated words are keywords too (the lexer cannot know the extensions).
 */
export function classifyToken(token: Token, target: ShaderTarget): void {
  const status = keywordStatus(token.text, target);
  if (status === 'identifier') {
    token.kind = 'identifier';
    token.category = '';
    return;
  }
  token.kind = 'keyword';
  token.category = status === 'reserved' ? 'reserved' : categoryOf(token.text);
}


function categoryOf(word: string): string {
  return KEYWORDS.get(word)?.category ?? '';
}

export function lex(input: string | SourceText, options: LexOptions = {}): LexResult {
  const text = typeof input === 'string' ? input : input.text;
  const lexer = new Lexer(text, options.fileId ?? 0, options.classify ?? 'all');
  return lexer.run();
}

/** Lexes a small fragment (used for `##` token pasting): returns the tokens without the EOF. */
export function lexFragment(text: string, fileId: number): { tokens: Token[]; clean: boolean } {
  const result = lex(text, { fileId, classify: 'none' });
  const tokens = result.tokens.filter((token) => token.kind !== 'eof');
  const clean = result.diagnostics.length === 0 && tokens.every((token) => token.kind !== 'error' && token.kind !== 'directive');
  return { tokens, clean };
}
