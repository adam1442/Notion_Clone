import { tokenize, type Token } from './tokenizer';
import type { BinOp, FormulaDiagnostic, Node } from './types';

export type ParseResult = { ok: true; ast: Node } | { ok: false; error: FormulaDiagnostic };

/** Recursion guard: a pasted `((((…` must produce an error, never a stack overflow. */
const MAX_DEPTH = 120;

/**
 * Binding powers (higher binds tighter). `not` sits between `and` and comparisons so that
 * `not a == b` means `not (a == b)`; unary minus binds tighter than `*` but looser than `^`, so
 * `-2 ^ 2` is `-(2 ^ 2)` as in mathematics. `^` is right-associative.
 */
const BINARY: Readonly<Record<string, { op: BinOp; bp: number; right?: boolean }>> = {
  or: { op: 'or', bp: 1 },
  '||': { op: 'or', bp: 1 },
  and: { op: 'and', bp: 2 },
  '&&': { op: 'and', bp: 2 },
  '==': { op: '==', bp: 4 },
  '!=': { op: '!=', bp: 4 },
  '<': { op: '<', bp: 5 },
  '>': { op: '>', bp: 5 },
  '<=': { op: '<=', bp: 5 },
  '>=': { op: '>=', bp: 5 },
  '+': { op: '+', bp: 6 },
  '-': { op: '-', bp: 6 },
  '*': { op: '*', bp: 7 },
  '/': { op: '/', bp: 7 },
  '%': { op: '%', bp: 7 },
  '^': { op: '^', bp: 9, right: true },
};
const NOT_BP = 3;
const NEG_BP = 8;

class ParseFailure extends Error {
  constructor(readonly diagnostic: FormulaDiagnostic) {
    super(diagnostic.code);
  }
}

class Parser {
  private pos = 0;
  private depth = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly length: number,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private fail(code: FormulaDiagnostic['code'], token: Token | undefined, params = {}): never {
    const at = token?.start ?? this.length;
    throw new ParseFailure({ code, params, start: at, end: token?.end ?? at });
  }

  private isPunct(text: string): boolean {
    const t = this.peek();
    return t?.kind === 'punct' && t.text === text;
  }

  private expectPunct(text: string): Token {
    const t = this.peek();
    if (!t) return this.fail('expectedClose', undefined, { expected: text });
    if (t.kind !== 'punct' || t.text !== text) return this.fail('expectedClose', t, { expected: text });
    this.pos += 1;
    return t;
  }

  parseAll(): Node {
    if (this.tokens.length === 0) this.fail('empty', undefined);
    const node = this.expression(0);
    const rest = this.peek();
    if (rest) this.fail('unexpectedToken', rest, { token: rest.text });
    return node;
  }

  private expression(minBp: number): Node {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) this.fail('tooDeep', this.peek());
    try {
      let left = this.prefix();
      for (;;) {
        const t = this.peek();
        if (!t || (t.kind !== 'op' && t.kind !== 'kw')) break;
        const info = BINARY[t.text];
        if (!info || info.bp < minBp) break;
        this.pos += 1;
        const right = this.expression(info.right ? info.bp : info.bp + 1);
        left = { t: 'bin', op: info.op, l: left, r: right, start: left.start, end: right.end };
      }
      return left;
    } finally {
      this.depth -= 1;
    }
  }

  private prefix(): Node {
    const t = this.peek();
    if (!t) return this.fail('unexpectedEnd', undefined);
    this.pos += 1;
    switch (t.kind) {
      case 'num':
        return { t: 'num', v: t.value as number, start: t.start, end: t.end };
      case 'str':
        return { t: 'str', v: t.value as string, start: t.start, end: t.end };
      case 'kw': {
        if (t.text === 'true' || t.text === 'false') {
          return { t: 'bool', v: t.text === 'true', start: t.start, end: t.end };
        }
        if (t.text === 'null') return { t: 'null', start: t.start, end: t.end };
        if (t.text === 'not') {
          const arg = this.expression(NOT_BP);
          return { t: 'un', op: 'not', arg, start: t.start, end: arg.end };
        }
        return this.fail('unexpectedToken', t, { token: t.text });
      }
      case 'op': {
        if (t.text === '-') {
          const arg = this.expression(NEG_BP);
          return { t: 'un', op: '-', arg, start: t.start, end: arg.end };
        }
        if (t.text === '!') {
          const arg = this.expression(NOT_BP);
          return { t: 'un', op: 'not', arg, start: t.start, end: arg.end };
        }
        return this.fail('unexpectedToken', t, { token: t.text });
      }
      case 'ident': {
        if (this.isPunct('(')) {
          this.pos += 1;
          const args: Node[] = [];
          if (!this.isPunct(')')) {
            for (;;) {
              args.push(this.expression(0));
              if (this.isPunct(',')) {
                this.pos += 1;
                continue;
              }
              break;
            }
          }
          const close = this.expectPunct(')');
          return { t: 'call', name: t.text, args, start: t.start, end: close.end };
        }
        return { t: 'var', name: t.text, start: t.start, end: t.end };
      }
      case 'punct': {
        if (t.text === '(') {
          const inner = this.expression(0);
          this.expectPunct(')');
          return inner;
        }
        if (t.text === '[') {
          const items: Node[] = [];
          if (!this.isPunct(']')) {
            for (;;) {
              items.push(this.expression(0));
              if (this.isPunct(',')) {
                this.pos += 1;
                continue;
              }
              break;
            }
          }
          const close = this.expectPunct(']');
          return { t: 'list', items, start: t.start, end: close.end };
        }
        return this.fail('unexpectedToken', t, { token: t.text });
      }
    }
  }
}

export function parse(source: string): ParseResult {
  const lexed = tokenize(source);
  if (!lexed.ok) return lexed;
  try {
    return { ok: true, ast: new Parser(lexed.tokens, source.length).parseAll() };
  } catch (error) {
    if (error instanceof ParseFailure) return { ok: false, error: error.diagnostic };
    throw error; // programmer error: surfaced by tests, never swallowed silently
  }
}

const quote = (s: string): string => JSON.stringify(s);

/**
 * Canonical source of an AST. Every compound expression is parenthesised, so
 * `parse(print(ast))` reproduces the tree exactly (property-tested), independent of precedence.
 */
export function print(node: Node): string {
  switch (node.t) {
    case 'num':
      return String(node.v);
    case 'str':
      return quote(node.v);
    case 'bool':
      return node.v ? 'true' : 'false';
    case 'null':
      return 'null';
    case 'var':
      return node.name;
    case 'list':
      return `[${node.items.map(print).join(', ')}]`;
    case 'call':
      return `${node.name}(${node.args.map(print).join(', ')})`;
    case 'un':
      return node.op === 'not' ? `(not ${print(node.arg)})` : `(-${print(node.arg)})`;
    case 'bin':
      return `(${print(node.l)} ${node.op} ${print(node.r)})`;
  }
}

/** Structural AST without source positions (for equality in tests and dependency hashing). */
export function strip(node: Node): unknown {
  switch (node.t) {
    case 'num':
    case 'str':
    case 'bool':
      return { t: node.t, v: node.v };
    case 'null':
      return { t: 'null' };
    case 'var':
      return { t: 'var', name: node.name };
    case 'list':
      return { t: 'list', items: node.items.map(strip) };
    case 'call':
      return { t: 'call', name: node.name, args: node.args.map(strip) };
    case 'un':
      return { t: 'un', op: node.op, arg: strip(node.arg) };
    case 'bin':
      return { t: 'bin', op: node.op, l: strip(node.l), r: strip(node.r) };
  }
}
