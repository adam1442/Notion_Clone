// Expression parsing (Pratt-style precedence climbing) with error recovery.
import type { ArrayDim, CallExpression, Expression, Identifier, InitializerList, Literal, LiteralType, TypeSpecifier } from './ast';
import { Codes } from './diagnostics';
import { ParserBase } from './parserCore';
import type { Token } from './tokens';

const ASSIGNMENT_OPERATORS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '^=', '|=']);

const BINARY_PRECEDENCE: Record<string, number> = {
  '||': 1,
  '^^': 2,
  '&&': 3,
  '|': 4,
  '^': 5,
  '&': 6,
  '==': 7,
  '!=': 7,
  '<': 8,
  '>': 8,
  '<=': 8,
  '>=': 8,
  '<<': 9,
  '>>': 9,
  '+': 10,
  '-': 10,
  '*': 11,
  '/': 11,
  '%': 11,
};

/**
 * Tallest tree an operator chain may grow to (keeps the AST shallow enough for recursive consumers). Binary chains are
 * cheap per level and long generated sums are legitimate; a postfix level costs several frames in the binder and checker.
 */
const MAX_BINARY_HEIGHT = 3000;
const MAX_POSTFIX_HEIGHT = 500;
/** GLSL has arrays of arrays, but no real shader needs more dimensions; each one nests the checker's array type. */
const MAX_ARRAY_DIMS = 64;
const UNARY_OPERATORS = new Set(['+', '-', '!', '~', '++', '--']);
/** Tokens an expression must never swallow: they end or restructure the enclosing construct. */
const SYNC_PUNCT = new Set([')', ']', '}', ';', ',', ':', '{']);

export abstract class ExpressionParser extends ParserBase {
  protected abstract parseTypeSpecifier(): TypeSpecifier;

  parseExpression(): Expression {
    if (!this.enter()) {
      return this.makeError('Nesting is too deep', null);
    }
    try {
      const mark = this.mark();
      const first = this.parseAssignment();
      if (!this.isP(',')) {
        return first;
      }
      const expressions = [first];
      while (this.acceptP(',') && this.guard()) {
        expressions.push(this.parseAssignment());
      }
      return this.make<Expression & { kind: 'SequenceExpression' }>('SequenceExpression', mark, { expressions });
    } finally {
      this.leave();
    }
  }

  protected parseAssignment(): Expression {
    const mark = this.mark();
    const left = this.parseConditional();
    const token = this.tok;
    if (token.kind === 'punct' && ASSIGNMENT_OPERATORS.has(token.text)) {
      if (!this.enter()) {
        return this.makeError('Nesting is too deep', this.advance());
      }
      this.advance();
      const right = this.parseAssignment();
      this.leave();
      return this.make<Expression & { kind: 'AssignmentExpression' }>('AssignmentExpression', mark, { operator: token.text, left, right });
    }
    return left;
  }

  protected parseConditional(): Expression {
    const mark = this.mark();
    const test = this.parseBinary(1);
    if (!this.isP('?')) {
      return test;
    }
    if (!this.enter()) {
      return this.makeError('Nesting is too deep', this.advance());
    }
    this.advance();
    const consequent = this.parseExpression();
    this.expectP(':', 'in the conditional expression');
    const alternate = this.parseAssignment();
    this.leave();
    return this.make<Expression & { kind: 'ConditionalExpression' }>('ConditionalExpression', mark, { test, consequent, alternate });
  }

  private parseBinary(minPrecedence: number): Expression {
    const mark = this.mark();
    const first = this.pos;
    let left = this.parseUnary();
    for (;;) {
      const token = this.tok;
      if (token.kind !== 'punct') {
        return left;
      }
      const precedence = BINARY_PRECEDENCE[token.text];
      if (precedence === undefined || precedence < minPrecedence) {
        return left;
      }
      if (this.isTooTall(left, first, MAX_BINARY_HEIGHT)) {
        this.report(Codes.UnexpectedToken, 'This expression is too long to analyse');
        return left;
      }
      this.advance();
      const right = this.parseBinary(precedence + 1);
      left = this.make<Expression & { kind: 'BinaryExpression' }>('BinaryExpression', mark, { operator: token.text, left, right });
    }
  }

  private parseUnary(): Expression {
    const token = this.tok;
    if (token.kind === 'punct' && UNARY_OPERATORS.has(token.text)) {
      if (!this.enter()) {
        return this.makeError('Nesting is too deep', this.advance());
      }
      const mark = this.mark();
      this.advance();
      const operand = this.parseUnary();
      this.leave();
      return this.make<Expression & { kind: 'UnaryExpression' }>('UnaryExpression', mark, { operator: token.text, prefix: true, operand });
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expression {
    const mark = this.mark();
    const first = this.pos;
    let expression = this.parsePrimary();
    for (;;) {
      const token = this.tok;
      if (token.kind !== 'punct') {
        return expression;
      }
      const continues = token.text === '.' || token.text === '[' || token.text === '(' || token.text === '++' || token.text === '--';
      if (continues && this.isTooTall(expression, first, MAX_POSTFIX_HEIGHT)) {
        this.report(Codes.UnexpectedToken, 'This expression is too long to analyse');
        return expression;
      }
      if (token.text === '.') {
        this.advance();
        const property = this.parseMemberName();
        expression = this.make<Expression & { kind: 'MemberExpression' }>('MemberExpression', mark, { object: expression, property });
      } else if (token.text === '[') {
        this.advance();
        const index = this.isP(']') ? this.errorHere('Expected an index expression') : this.parseExpression();
        this.expectP(']');
        expression = this.make<Expression & { kind: 'IndexExpression' }>('IndexExpression', mark, { object: expression, index });
      } else if (token.text === '(') {
        expression = this.finishCall(mark, expression, false);
      } else if (token.text === '++' || token.text === '--') {
        this.advance();
        expression = this.make<Expression & { kind: 'UnaryExpression' }>('UnaryExpression', mark, { operator: token.text, prefix: false, operand: expression });
      } else {
        return expression;
      }
    }
  }

  private errorHere(message: string): Expression {
    this.report(Codes.UnexpectedToken, `${message} but found ${this.describe(this.tok)}`);
    return this.makeError(message, null);
  }

  /** The name after `.`. A keyword that begins the next line is not swallowed (the user is still typing `a.`). */
  private parseMemberName(): Identifier {
    const token = this.tok;
    if (token.kind === 'identifier' || (token.kind === 'keyword' && !token.startsLine() && token.category !== 'control')) {
      const mark = this.mark();
      this.advance();
      return this.make<Identifier>('Identifier', mark, { name: token.text, missing: false });
    }
    this.reportExpected("a member name after '.'");
    return this.makeMissing<Identifier>('Identifier', { name: '', missing: true });
  }

  protected finishCall(mark: ReturnType<ParserBase['mark']>, callee: Expression | TypeSpecifier, isConstructor: boolean): CallExpression {
    this.advance(); // '('
    const args: Expression[] = [];
    const nested = this.enter();
    if (nested && !this.isP(')')) {
      while (this.guard()) {
        const before = this.pos;
        args.push(this.parseAssignment());
        if (this.acceptP(',')) {
          continue;
        }
        if (this.pos === before) {
          break;
        }
        break;
      }
    }
    if (nested) {
      this.leave();
    }
    this.expectP(')', 'to close the argument list');
    return this.make<CallExpression>('CallExpression', mark, { callee, args, isConstructor });
  }

  private literalType(token: Token): LiteralType {
    const suffix = token.suffix.toLowerCase();
    if (token.kind === 'bool') {
      return 'bool';
    }
    if (token.kind === 'int') {
      if (suffix === 'ul') {
        return 'uint64';
      }
      if (suffix === 'l') {
        return 'int64';
      }
      return suffix === 'u' ? 'uint' : 'int';
    }
    if (suffix === 'lf') {
      return 'double';
    }
    return suffix === 'hf' ? 'float16' : 'float';
  }

  protected parsePrimary(): Expression {
    const token = this.tok;
    const mark = this.mark();
    switch (token.kind) {
      case 'int':
      case 'float':
      case 'bool': {
        this.advance();
        const value = token.kind === 'bool' ? token.value === 1 : (token.value ?? 0);
        return this.make<Literal>('Literal', mark, { literalType: this.literalType(token), raw: token.text, value });
      }
      case 'identifier':
        return this.parseIdentifierPrimary(mark);
      case 'keyword':
        return this.parseKeywordPrimary(mark);
      case 'punct':
        if (token.text === '(') {
          if (!this.enter()) {
            return this.makeError('Nesting is too deep', this.advance());
          }
          this.advance();
          const expression = this.parseExpression();
          this.expectP(')');
          this.leave();
          return this.make<Expression & { kind: 'ParenExpression' }>('ParenExpression', mark, { expression });
        }
        if (SYNC_PUNCT.has(token.text)) {
          this.report(Codes.UnexpectedToken, `Expected an expression but found '${token.text}'`);
          return this.makeError('Expected an expression', null);
        }
        this.report(Codes.UnexpectedToken, `Unexpected '${token.text}' in expression`);
        return this.makeError(`Unexpected '${token.text}'`, this.advance());
      case 'error':
        // The lexer already reported this character.
        return this.makeError('Invalid token', this.advance());
      default:
        this.report(Codes.UnexpectedToken, `Expected an expression but found ${this.describe(token)}`);
        return this.makeError('Expected an expression', token.kind === 'eof' ? null : null);
    }
  }

  private parseIdentifierPrimary(mark: ReturnType<ParserBase['mark']>): Expression {
    const token = this.tok;
    const next = this.peekAt(1);
    if (this.isTypeName(token.text) && next.isPunct('[')) {
      const typeSpec = this.parseTypeSpecifier();
      if (this.isP('(')) {
        return this.finishCall(mark, typeSpec, true);
      }
      this.reportExpected("'(' after the array type");
      return this.makeError('Expected an array constructor', null);
    }
    this.advance();
    const identifier = this.make<Identifier>('Identifier', mark, { name: token.text, missing: false });
    return identifier;
  }

  private parseKeywordPrimary(mark: ReturnType<ParserBase['mark']>): Expression {
    const token = this.tok;
    if (token.category === 'type') {
      const next = this.peekAt(1);
      if (next.isPunct('(') || next.isPunct('[')) {
        const typeSpec = this.parseTypeSpecifier();
        if (this.isP('(')) {
          return this.finishCall(mark, typeSpec, true);
        }
        this.reportExpected("'(' after the type");
        return this.makeError('Expected a constructor call', null);
      }
      this.report(Codes.UnexpectedToken, `Expected an expression but found type '${token.text}'`);
      return this.makeError('Expected an expression', null);
    }
    if (token.category === 'other-qualifier' && this.peekAt(1).isPunct('(')) {
      this.advance();
      return this.make<Identifier>('Identifier', mark, { name: token.text, missing: false });
    }
    if (token.category === 'reserved') {
      this.report(Codes.ReservedWord, `'${token.text}' is reserved for future use and cannot be used as a name`);
      this.advance();
      return this.make<Identifier>('Identifier', mark, { name: token.text, missing: false });
    }
    this.report(Codes.UnexpectedToken, `Expected an expression but found '${token.text}'`);
    return this.makeError('Expected an expression', null);
  }

  protected parseArrayDims(): ArrayDim[] {
    const dims: ArrayDim[] = [];
    while (this.isP('[') && this.guard()) {
      if (dims.length >= MAX_ARRAY_DIMS) {
        this.report(Codes.UnexpectedToken, 'Too many array dimensions');
        break;
      }
      // A size can itself be an array constructor (`float[float[…`), which comes back here without passing any guard.
      if (!this.enter()) {
        this.advance();
        break;
      }
      const mark = this.mark();
      this.advance();
      const size = this.isP(']') ? null : this.parseConditional();
      this.leave();
      this.expectP(']');
      dims.push(this.make<ArrayDim>('ArrayDim', mark, { size }));
    }
    return dims;
  }

  protected parseInitializer(): Expression {
    if (!this.isP('{')) {
      return this.parseAssignment();
    }
    if (!this.enter()) {
      return this.makeError('Nesting is too deep', this.advance());
    }
    const mark = this.mark();
    this.advance();
    const elements: Expression[] = [];
    while (!this.isP('}') && !this.atEof && this.guard()) {
      const before = this.pos;
      elements.push(this.parseInitializer());
      if (!this.acceptP(',')) {
        break;
      }
      if (this.pos === before) {
        this.advance();
      }
    }
    this.expectP('}', 'to close the initializer list');
    this.leave();
    return this.make<InitializerList>('InitializerList', mark, { elements });
  }
}
