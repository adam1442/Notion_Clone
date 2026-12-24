// Token cursor, node factory and error reporting shared by the expression and declaration parsers.
import { childrenOf } from './ast';
import type { ErrorNode, Node, NodeBase } from './ast';
import { Codes, DiagnosticBag } from './diagnostics';
import type { Severity } from './diagnostics';
import type { Token } from './tokens';

export interface Mark {
  start: number;
  fileId: number;
  fromMacro: boolean;
}

type Props<N extends Node> = Omit<N, keyof NodeBase | 'kind'>;

const MAX_DEPTH = 300;

export abstract class ParserBase {
  protected pos = 0;
  protected prev: Token | null = null;
  protected readonly bag = new DiagnosticBag();
  protected nextId = 1;
  protected typeScopes: Array<Set<string>> = [new Set()];
  private lastErrorPos = -1;
  private fuel: number;
  private depth = 0;
  /** Memo for `heightOf`; stays empty unless a file has a very long expression. */
  private readonly heights = new WeakMap<Node, number>();

  constructor(protected readonly tokens: Token[]) {
    this.fuel = tokens.length * 12 + 2000;
  }

  // --- cursor -------------------------------------------------------------------------------------------------------

  protected get tok(): Token {
    return this.tokens[this.pos];
  }

  protected peekAt(offset: number): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  protected get atEof(): boolean {
    return this.tokens[this.pos].kind === 'eof';
  }

  protected advance(): Token {
    const token = this.tokens[this.pos];
    if (token.kind !== 'eof') {
      this.pos++;
    }
    this.prev = token;
    return token;
  }

  protected isP(text: string): boolean {
    const token = this.tokens[this.pos];
    return token.kind === 'punct' && token.text === text;
  }

  protected isKeyword(text: string): boolean {
    const token = this.tokens[this.pos];
    return token.kind === 'keyword' && token.text === text;
  }

  protected acceptP(text: string): Token | null {
    return this.isP(text) ? this.advance() : null;
  }

  protected expectP(text: string, context = ''): Token | null {
    if (this.isP(text)) {
      return this.advance();
    }
    this.reportExpected(`'${text}'${context ? ` ${context}` : ''}`);
    return null;
  }

  protected describe(token: Token): string {
    return token.kind === 'eof' ? 'end of file' : `'${token.text}'`;
  }

  protected reportExpected(what: string): void {
    this.report(Codes.ExpectedToken, `Expected ${what} but found ${this.describe(this.tok)}`);
  }

  /** Reports at the current token — at most one diagnostic per token position, so one mistake gives one message. */
  protected report(code: string, message: string, token: Token = this.tok, severity: Severity = 'error'): void {
    if (token === this.tok) {
      if (this.pos === this.lastErrorPos) {
        return;
      }
      this.lastErrorPos = this.pos;
    }
    this.bag.add(code, severity, message, token.fileId, { start: token.start, end: token.end });
  }

  /** Returns false when the parser has run out of fuel (a safety net: no input may make it loop forever). */
  protected guard(): boolean {
    if (--this.fuel > 0) {
      return true;
    }
    if (this.fuel === 0) {
      this.report(Codes.ParserFuelExhausted, 'The file is too complex to analyse; the rest is ignored');
    }
    this.pos = this.tokens.length - 1;
    return false;
  }

  /** Recursion guard against pathological nesting. */
  protected enter(): boolean {
    if (this.depth >= MAX_DEPTH) {
      this.report(Codes.UnexpectedToken, 'Nesting is too deep');
      return false;
    }
    this.depth++;
    return true;
  }

  protected leave(): void {
    this.depth--;
  }

  // --- nodes --------------------------------------------------------------------------------------------------------

  protected mark(): Mark {
    const token = this.tok;
    return { start: token.start, fileId: token.fileId, fromMacro: token.origin !== null };
  }

  protected markOf(node: Node): Mark {
    return { start: node.range.start, fileId: node.fileId, fromMacro: false };
  }

  /** Creates a node spanning from `mark` to the last consumed token (children widen it for macro-expanded code). */
  protected make<N extends Node>(kind: N['kind'], mark: Mark, props: Props<N>): N {
    const prev = this.prev;
    let end = mark.start;
    if (prev !== null && prev.fileId === mark.fileId) {
      end = Math.max(prev.end, mark.start);
    }
    const node = { kind, id: this.nextId++, range: { start: mark.start, end }, fileId: mark.fileId, parent: null, ...props } as unknown as N;
    if (mark.fromMacro || (prev !== null && prev.origin !== null)) {
      this.widenToChildren(node);
    }
    if (kind === 'Identifier' && prev !== null && prev.origin !== null) {
      (node as unknown as { viaMacro: string }).viaMacro = prev.origin.macro;
    }
    return node;
  }

  /**
   * Has the tree of `node`, parsed from token `first`, reached `limit` levels?
   *
   * `depth` only bounds the parser's own recursion. Loops that fold `a + b + …` or `a[0][0]…` build tall trees without
   * recursing, and those add up across nesting levels, so they must stop on the height of the tree itself: the binder,
   * checker and printer walk it recursively. Every level consumes a token, so shorter expressions (all normal code)
   * are never measured.
   */
  protected isTooTall(node: Node, first: number, limit: number): boolean {
    return this.pos - first >= limit && this.heightOf(node) >= limit;
  }

  private heightOf(node: Node): number {
    let height = this.heights.get(node);
    if (height === undefined) {
      height = 1;
      for (const child of childrenOf(node)) {
        height = Math.max(height, this.heightOf(child) + 1);
      }
      this.heights.set(node, height);
    }
    return height;
  }

  private widenToChildren(node: Node): void {
    let { start, end } = node.range;
    for (const child of childrenOf(node)) {
      if (child.fileId === node.fileId) {
        start = Math.min(start, child.range.start);
        end = Math.max(end, child.range.end);
      }
    }
    node.range = { start, end };
  }

  /** A zero-width node at the current token (something that should be here but is not). */
  protected makeMissing<N extends Node>(kind: N['kind'], props: Props<N>): N {
    const token = this.tok;
    return { kind, id: this.nextId++, range: { start: token.start, end: token.start }, fileId: token.fileId, parent: null, ...props } as unknown as N;
  }

  protected makeError(message: string, consumed: Token | null): ErrorNode {
    const token = consumed ?? this.tok;
    const range = consumed ? { start: consumed.start, end: consumed.end } : { start: token.start, end: token.start };
    return { kind: 'ErrorNode', id: this.nextId++, range, fileId: token.fileId, parent: null, message, skipped: consumed ? consumed.text : '' };
  }

  // --- type names (struct names are the only user-defined types in GLSL) -------------------------------------------

  protected pushScope(): void {
    this.typeScopes.push(new Set());
  }

  protected popScope(): void {
    if (this.typeScopes.length > 1) {
      this.typeScopes.pop();
    }
  }

  protected declareType(name: string): void {
    this.typeScopes[this.typeScopes.length - 1].add(name);
  }

  protected isTypeName(name: string): boolean {
    for (let index = this.typeScopes.length - 1; index >= 0; index--) {
      if (this.typeScopes[index].has(name)) {
        return true;
      }
    }
    return false;
  }
}
