// Declarations and statements. Error-tolerant: never throws, always consumes at least one token per loop turn,
// resynchronises at `;`, `}` and declaration starts, and keeps the AST of the valid rest of the file.
import { setParents } from './ast';
import type {
  AnyQualifier,
  CaseLabel,
  CompoundStatement,
  Declarator,
  Expression,
  FieldDeclaration,
  FunctionDefinition,
  FunctionPrototype,
  Identifier,
  InterfaceBlock,
  LayoutId,
  LayoutQualifier,
  Node,
  Parameter,
  PrecisionDeclaration,
  Qualifier,
  Statement,
  StructSpecifier,
  TranslationUnit,
  TypeSpecifier,
  VariableDeclaration,
} from './ast';
import { Codes } from './diagnostics';
import type { Diagnostic } from './diagnostics';
import { isQualifierCategory } from './keywords';
import { ExpressionParser } from './parserExpr';
import type { PreprocessResult } from './preprocessor';
import type { Token } from './tokens';

export interface ParseResult {
  ast: TranslationUnit;
  /** Parser diagnostics only (the preprocessor's are in `PreprocessResult`). */
  diagnostics: Diagnostic[];
}

const CONTROL_KEYWORDS = new Set(['if', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'discard']);

class Parser extends ExpressionParser {
  parseTranslationUnit(): TranslationUnit {
    const mark = this.mark();
    const declarations: Node[] = [];
    while (!this.atEof && this.guard()) {
      const before = this.pos;
      const declaration = this.parseExternalDeclaration();
      if (declaration !== null) {
        declarations.push(declaration);
      }
      if (this.pos === before) {
        this.report(Codes.UnexpectedToken, `Unexpected ${this.describe(this.tok)}`);
        this.advance();
      }
    }
    const eof = this.tok;
    const unit = this.make<TranslationUnit>('TranslationUnit', mark, { declarations });
    unit.range = { start: 0, end: eof.end };
    unit.fileId = eof.fileId;
    return unit;
  }

  diagnosticsList(): Diagnostic[] {
    return this.bag.items;
  }

  // --- recovery -----------------------------------------------------------------------------------------------------

  /** Skips tokens until a `;` (consumed), a block end, or the start of a new top-level-looking declaration. */
  private skipToSync(stopAtDeclarationStart: boolean): string {
    const skipped: string[] = [];
    let braces = 0;
    while (!this.atEof && this.guard()) {
      const token = this.tok;
      if (token.kind === 'punct') {
        if (token.text === ';' && braces === 0) {
          this.advance();
          break;
        }
        if (token.text === '{') {
          braces++;
        } else if (token.text === '}') {
          if (braces === 0) {
            break;
          }
          braces--;
          if (braces === 0) {
            skipped.push(this.advance().text);
            break;
          }
        }
      }
      if (stopAtDeclarationStart && braces === 0 && skipped.length > 0 && token.startsLine() && this.startsDeclaration()) {
        break;
      }
      skipped.push(this.advance().text);
    }
    return skipped.join(' ');
  }

  private expectSemicolon(): void {
    if (this.acceptP(';')) {
      return;
    }
    this.reportExpected("';'");
    // Garbage on the same line is dropped up to the `;`; a token on the next line starts the next statement.
    const token = this.tok;
    if (token.kind === 'eof' || token.startsLine() || token.isPunct('}')) {
      return;
    }
    while (!this.atEof && !this.tok.startsLine() && !this.isP('}') && !this.isP(';') && this.guard()) {
      this.advance();
    }
    this.acceptP(';');
  }

  // --- declarations -------------------------------------------------------------------------------------------------

  private parseExternalDeclaration(): Node | null {
    const token = this.tok;
    if (token.isPunct(';')) {
      const mark = this.mark();
      this.advance();
      return this.make<Node & { kind: 'EmptyDeclaration' }>('EmptyDeclaration', mark, {});
    }
    if (token.isPunct('}')) {
      this.report(Codes.UnbalancedClosingBrace, "Unmatched '}'");
      this.advance();
      return null;
    }
    if (token.kind === 'keyword' && token.text === 'precision') {
      return this.parsePrecision();
    }
    if (this.startsDeclaration()) {
      return this.parseDeclarationOrFunction(true);
    }
    this.report(Codes.UnexpectedToken, `Unexpected ${this.describe(token)} at global scope`);
    const mark = this.mark();
    const first = this.advance();
    const skipped = [first.text, this.skipToSync(true)].filter(Boolean).join(' ');
    const error = this.makeError(`Unexpected ${token.text}`, null);
    error.range = { start: mark.start, end: this.prev ? Math.max(this.prev.end, first.end) : first.end };
    error.skipped = skipped;
    return error;
  }

  /** `nonuniformEXT(i)` at the start of a statement is a call; every other qualifier keyword starts a declaration. */
  private startsQualifier(token: Token): boolean {
    return token.kind === 'keyword' && isQualifierCategory(token.category) && !(token.text === 'nonuniformEXT' && this.peekAt(1).isPunct('('));
  }

  /** Does the current position begin a declaration (as opposed to an expression statement)? */
  protected startsDeclaration(): boolean {
    const token = this.tok;
    const next = this.peekAt(1);
    if (token.kind === 'keyword') {
      if (token.category === 'type') {
        if (next.isPunct('(')) {
          return false;
        }
        if (next.isPunct('[')) {
          return !this.arrayThenParen(1);
        }
        return true;
      }
      if (token.category === 'struct' || token.category === 'precision') {
        return true;
      }
      return this.startsQualifier(token);
    }
    if (token.kind !== 'identifier') {
      return false;
    }
    if (this.isTypeName(token.text)) {
      if (next.isPunct('(')) {
        return false;
      }
      if (next.isPunct('[')) {
        return !this.arrayThenParen(1);
      }
      return next.kind === 'identifier';
    }
    if (next.kind === 'identifier') {
      return true;
    }
    if (next.isPunct('[')) {
      return this.isArrayThenName(1);
    }
    return false;
  }

  private skipBrackets(from: number): Token | null {
    let offset = from;
    while (this.peekAt(offset).isPunct('[')) {
      let depth = 0;
      for (;;) {
        const token = this.peekAt(offset);
        if (token.kind === 'eof') {
          return null;
        }
        if (token.isPunct('[')) {
          depth++;
        } else if (token.isPunct(']')) {
          depth--;
          if (depth === 0) {
            offset++;
            break;
          }
        }
        offset++;
      }
    }
    return this.peekAt(offset);
  }

  private isArrayThenName(from: number): boolean {
    const after = this.skipBrackets(from);
    return after !== null && after.kind === 'identifier';
  }

  private arrayThenParen(from: number): boolean {
    const after = this.skipBrackets(from);
    return after !== null && after.isPunct('(');
  }

  private parseQualifiers(): AnyQualifier[] {
    const qualifiers: AnyQualifier[] = [];
    while (this.tok.kind === 'keyword' && this.startsQualifier(this.tok) && this.guard()) {
      const token = this.tok;
      if (token.category === 'layout') {
        qualifiers.push(this.parseLayout());
      } else if (token.category === 'subroutine') {
        qualifiers.push(this.parseSubroutineQualifier());
      } else {
        const mark = this.mark();
        this.advance();
        qualifiers.push(this.make<Qualifier>('Qualifier', mark, { name: token.text, category: token.category, subroutineTypes: [] }));
      }
    }
    return qualifiers;
  }

  private parseSubroutineQualifier(): Qualifier {
    const mark = this.mark();
    const token = this.advance();
    const subroutineTypes: Identifier[] = [];
    if (this.acceptP('(')) {
      while (!this.isP(')') && !this.atEof && this.guard()) {
        if (this.tok.kind === 'identifier') {
          const idMark = this.mark();
          const name = this.advance();
          subroutineTypes.push(this.make<Identifier>('Identifier', idMark, { name: name.text, missing: false }));
        } else {
          this.reportExpected('a subroutine type name');
          break;
        }
        if (!this.acceptP(',')) {
          break;
        }
      }
      this.expectP(')');
    }
    return this.make<Qualifier>('Qualifier', mark, { name: token.text, category: 'subroutine', subroutineTypes });
  }

  private parseLayout(): LayoutQualifier {
    const mark = this.mark();
    this.advance(); // layout
    const ids: LayoutId[] = [];
    if (this.expectP('(')) {
      while (!this.isP(')') && !this.atEof && this.guard()) {
        const token = this.tok;
        if (token.isWord()) {
          const idMark = this.mark();
          this.advance();
          let value: Expression | null = null;
          if (this.acceptP('=')) {
            value = this.parseConditional();
          }
          ids.push(this.make<LayoutId>('LayoutId', idMark, { name: token.text, value }));
        } else if (token.isPunct(',')) {
          this.advance();
          continue;
        } else if (token.kind === 'punct' && (token.text === ';' || token.text === '{' || token.text === '}')) {
          break;
        } else {
          this.reportExpected('a layout qualifier name');
          this.advance();
          continue;
        }
        if (!this.acceptP(',')) {
          break;
        }
      }
      this.expectP(')', 'to close layout(');
    }
    return this.make<LayoutQualifier>('LayoutQualifier', mark, { ids });
  }

  private isTypeStart(): boolean {
    const token = this.tok;
    return (token.kind === 'keyword' && (token.category === 'type' || token.category === 'struct' || token.category === 'reserved')) || token.kind === 'identifier';
  }

  protected parseTypeSpecifier(): TypeSpecifier {
    const mark = this.mark();
    const token = this.tok;
    if (token.kind === 'keyword' && token.category === 'struct') {
      return this.parseStructType(mark);
    }
    if (token.kind === 'keyword' && token.category === 'type') {
      this.advance();
      const arraySizes = this.parseArrayDims();
      return this.make<TypeSpecifier>('TypeSpecifier', mark, { name: token.text, builtin: true, struct: null, arraySizes });
    }
    if (token.kind === 'identifier' || (token.kind === 'keyword' && token.category === 'reserved')) {
      if (token.kind === 'keyword') {
        this.report(Codes.ReservedWord, `'${token.text}' is reserved for future use`);
      }
      this.advance();
      const arraySizes = this.parseArrayDims();
      return this.make<TypeSpecifier>('TypeSpecifier', mark, { name: token.text, builtin: false, struct: null, arraySizes });
    }
    this.reportExpected('a type');
    return this.makeMissing<TypeSpecifier>('TypeSpecifier', { name: '', builtin: false, struct: null, arraySizes: [] });
  }

  private parseStructType(mark: ReturnType<Parser['mark']>): TypeSpecifier {
    const structMark = this.mark();
    this.advance(); // struct
    let name: Identifier | null = null;
    if (this.tok.kind === 'identifier') {
      const nameMark = this.mark();
      const nameToken = this.advance();
      name = this.make<Identifier>('Identifier', nameMark, { name: nameToken.text, missing: false });
    }
    let members: FieldDeclaration[] = [];
    let hasBody = false;
    if (this.isP('{')) {
      hasBody = true;
      this.advance();
      if (name) {
        this.declareType(name.name);
      }
      if (this.enter()) {
        members = this.parseMembers();
        this.expectP('}', 'to close the struct');
        this.leave();
      }
    } else if (name === null) {
      this.reportExpected("'{' after 'struct'");
    }
    const struct = hasBody || name === null ? this.make<StructSpecifier>('StructSpecifier', structMark, { name, members }) : null;
    const arraySizes = this.parseArrayDims();
    return this.make<TypeSpecifier>('TypeSpecifier', mark, { name: name?.name ?? '', builtin: false, struct, arraySizes });
  }

  private parseMembers(): FieldDeclaration[] {
    const members: FieldDeclaration[] = [];
    while (!this.isP('}') && !this.atEof && this.guard()) {
      const before = this.pos;
      const member = this.parseFieldDeclaration();
      if (member) {
        members.push(member);
      }
      if (this.pos === before) {
        this.report(Codes.UnexpectedToken, `Unexpected ${this.describe(this.tok)} in a member list`);
        this.advance();
      }
    }
    return members;
  }

  private parseFieldDeclaration(): FieldDeclaration | null {
    const mark = this.mark();
    const qualifiers = this.parseQualifiers();
    if (!this.isTypeStart()) {
      this.reportExpected('a member declaration');
      if (!this.isP('}')) {
        this.skipToSync(false);
      }
      return null;
    }
    const typeSpec = this.parseTypeSpecifier();
    const declarators = this.parseDeclarators();
    this.expectSemicolon();
    return this.make<FieldDeclaration>('FieldDeclaration', mark, { qualifiers, typeSpec, declarators });
  }

  private parseDeclarators(): Declarator[] {
    const declarators: Declarator[] = [];
    while (this.guard()) {
      const mark = this.mark();
      let name: Identifier;
      const token = this.tok;
      if (token.kind === 'identifier' || (token.kind === 'keyword' && token.category === 'reserved')) {
        if (token.kind === 'keyword') {
          this.report(Codes.ReservedWord, `'${token.text}' is reserved for future use`);
        }
        const nameMark = this.mark();
        this.advance();
        name = this.make<Identifier>('Identifier', nameMark, { name: token.text, missing: false });
      } else {
        this.reportExpected('a name');
        name = this.makeMissing<Identifier>('Identifier', { name: '', missing: true });
        declarators.push(this.make<Declarator>('Declarator', mark, { name, arraySizes: [], initializer: null }));
        break;
      }
      const arraySizes = this.parseArrayDims();
      let initializer: Expression | null = null;
      if (this.acceptP('=')) {
        initializer = this.parseInitializer();
      }
      declarators.push(this.make<Declarator>('Declarator', mark, { name, arraySizes, initializer }));
      if (!this.acceptP(',')) {
        break;
      }
    }
    return declarators;
  }

  private parsePrecision(): PrecisionDeclaration {
    const mark = this.mark();
    this.advance();
    let precision = '';
    if (this.tok.kind === 'keyword' && this.tok.category === 'precision-qualifier') {
      precision = this.advance().text;
    } else {
      this.reportExpected('highp, mediump or lowp');
    }
    const typeSpec = this.isTypeStart() ? this.parseTypeSpecifier() : null;
    if (typeSpec === null) {
      this.reportExpected('a type');
    }
    this.expectSemicolon();
    return this.make<PrecisionDeclaration>('PrecisionDeclaration', mark, { precision, typeSpec });
  }

  /** Global or local declaration (variables, structs, blocks, prototypes, definitions). */
  private parseDeclarationOrFunction(global: boolean): Node {
    const mark = this.mark();
    const qualifiers = this.parseQualifiers();
    const token = this.tok;
    if (global && qualifiers.length > 0 && token.kind === 'identifier' && this.peekAt(1).isPunct('{')) {
      return this.parseInterfaceBlock(mark, qualifiers);
    }
    if (qualifiers.length > 0 && token.isPunct(';')) {
      this.advance();
      return this.make<VariableDeclaration>('VariableDeclaration', mark, { qualifiers, typeSpec: null, declarators: [] });
    }
    if (qualifiers.length > 0 && token.kind === 'identifier' && !this.isTypeName(token.text) && (this.peekAt(1).isPunct(';') || this.peekAt(1).isPunct(','))) {
      const declarators = this.parseDeclarators();
      this.expectSemicolon();
      return this.make<VariableDeclaration>('VariableDeclaration', mark, { qualifiers, typeSpec: null, declarators });
    }
    if (!this.isTypeStart()) {
      this.reportExpected('a type');
      const skipped = this.skipToSync(true);
      const error = this.makeError('Expected a type', null);
      error.skipped = skipped;
      return error;
    }
    const typeSpec = this.parseTypeSpecifier();
    if (this.isP(';')) {
      this.advance();
      return this.make<VariableDeclaration>('VariableDeclaration', mark, { qualifiers, typeSpec, declarators: [] });
    }
    if (global && this.tok.kind === 'identifier' && this.peekAt(1).isPunct('(')) {
      return this.parseFunction(mark, qualifiers, typeSpec);
    }
    const declarators = this.parseDeclarators();
    this.expectSemicolon();
    return this.make<VariableDeclaration>('VariableDeclaration', mark, { qualifiers, typeSpec, declarators });
  }

  private parseInterfaceBlock(mark: ReturnType<Parser['mark']>, qualifiers: AnyQualifier[]): InterfaceBlock {
    const nameMark = this.mark();
    const nameToken = this.advance();
    const name = this.make<Identifier>('Identifier', nameMark, { name: nameToken.text, missing: false });
    this.advance(); // {
    const members = this.parseMembers();
    this.expectP('}', 'to close the block');
    let instance: Declarator | null = null;
    if (this.tok.kind === 'identifier') {
      const instanceMark = this.mark();
      const instanceToken = this.advance();
      const instanceName = this.make<Identifier>('Identifier', instanceMark, { name: instanceToken.text, missing: false });
      const arraySizes = this.parseArrayDims();
      instance = this.make<Declarator>('Declarator', instanceMark, { name: instanceName, arraySizes, initializer: null });
    }
    this.expectSemicolon();
    return this.make<InterfaceBlock>('InterfaceBlock', mark, { qualifiers, name, members, instance });
  }

  private parseFunction(mark: ReturnType<Parser['mark']>, qualifiers: AnyQualifier[], returnType: TypeSpecifier): Node {
    const nameMark = this.mark();
    const nameToken = this.advance();
    const name = this.make<Identifier>('Identifier', nameMark, { name: nameToken.text, missing: false });
    this.advance(); // (
    const params = this.parseParameters();
    this.expectP(')', 'to close the parameter list');
    const prototype = this.make<FunctionPrototype>('FunctionPrototype', mark, { qualifiers, returnType, name, params });
    if (this.isP('{')) {
      const body = this.parseCompound();
      return this.make<FunctionDefinition>('FunctionDefinition', mark, { prototype, body });
    }
    if (this.isP(';')) {
      this.advance();
      prototype.range = { start: prototype.range.start, end: this.prev ? this.prev.end : prototype.range.end };
      return prototype;
    }
    this.reportExpected("';' or '{' after the function declarator");
    return prototype;
  }

  private parseParameters(): Parameter[] {
    const params: Parameter[] = [];
    if (this.isP(')')) {
      return params;
    }
    if (this.tok.kind === 'keyword' && this.tok.text === 'void' && this.peekAt(1).isPunct(')')) {
      this.advance();
      return params;
    }
    while (this.guard()) {
      const mark = this.mark();
      const qualifiers = this.parseQualifiers();
      if (!this.isTypeStart()) {
        this.reportExpected('a parameter type');
        break;
      }
      const typeSpec = this.parseTypeSpecifier();
      let name: Identifier | null = null;
      if (this.tok.kind === 'identifier') {
        const nameMark = this.mark();
        const nameToken = this.advance();
        name = this.make<Identifier>('Identifier', nameMark, { name: nameToken.text, missing: false });
      }
      const arraySizes = this.parseArrayDims();
      params.push(this.make<Parameter>('Parameter', mark, { qualifiers, typeSpec, name, arraySizes }));
      if (!this.acceptP(',')) {
        break;
      }
    }
    return params;
  }

  // --- statements ---------------------------------------------------------------------------------------------------

  private parseCompound(): CompoundStatement {
    const mark = this.mark();
    this.expectP('{');
    this.pushScope();
    const statements: Node[] = [];
    while (!this.isP('}') && !this.atEof && this.guard()) {
      const before = this.pos;
      statements.push(this.parseStatement());
      if (this.pos === before) {
        this.report(Codes.UnexpectedToken, `Unexpected ${this.describe(this.tok)}`);
        this.advance();
      }
    }
    this.popScope();
    this.expectP('}', 'to close the block');
    return this.make<CompoundStatement>('CompoundStatement', mark, { statements });
  }

  private parseStatement(): Statement {
    if (!this.enter()) {
      const error = this.makeError('Nesting is too deep', this.advance());
      return this.make<Statement & { kind: 'ExpressionStatement' }>('ExpressionStatement', this.markOf(error), { expression: error });
    }
    try {
      this.skipAttributes();
      return this.parseStatementInner();
    } finally {
      this.leave();
    }
  }

  /** `[[unroll]]`, `[[branch, flatten]]` (GL_EXT_control_flow_attributes) are hints: consumed, not kept in the tree. */
  private skipAttributes(): void {
    while (this.tok.text === '[' && this.tokens[this.pos + 1]?.text === '[') {
      let depth = 0;
      do {
        depth += this.tok.text === '[' ? 1 : this.tok.text === ']' ? -1 : 0;
        this.advance();
      } while (depth > 0 && this.tok.kind !== 'eof' && !';{'.includes(this.tok.text));
    }
  }

  private parseStatementInner(): Statement {
    const token = this.tok;
    const mark = this.mark();
    if (token.isPunct('{')) {
      return this.parseCompound();
    }
    if (token.isPunct(';')) {
      this.advance();
      return this.make<Statement & { kind: 'EmptyStatement' }>('EmptyStatement', mark, {});
    }
    if (token.kind === 'keyword') {
      if (CONTROL_KEYWORDS.has(token.text)) {
        return this.parseControl(mark, token);
      }
      if (token.category === 'jump-extension') {
        this.advance();
        this.expectSemicolon();
        return this.make<Statement & { kind: 'JumpStatement' }>('JumpStatement', mark, { keyword: token.text, value: null });
      }
      if (token.category === 'precision') {
        const declaration = this.parsePrecision();
        return this.make<Statement & { kind: 'DeclarationStatement' }>('DeclarationStatement', mark, { declaration });
      }
    }
    if (this.startsDeclaration()) {
      const declaration = this.parseDeclarationOrFunction(false);
      if (declaration.kind === 'VariableDeclaration') {
        return this.make<Statement & { kind: 'DeclarationStatement' }>('DeclarationStatement', mark, { declaration });
      }
      return this.make<Statement & { kind: 'ExpressionStatement' }>('ExpressionStatement', mark, { expression: declaration as Expression });
    }
    const expression = this.parseExpression();
    this.expectSemicolon();
    return this.make<Statement & { kind: 'ExpressionStatement' }>('ExpressionStatement', mark, { expression });
  }

  private parseControl(mark: ReturnType<Parser['mark']>, token: Token): Statement {
    switch (token.text) {
      case 'if':
        return this.parseIf(mark);
      case 'for':
        return this.parseFor(mark);
      case 'while':
        return this.parseWhile(mark);
      case 'do':
        return this.parseDoWhile(mark);
      case 'switch':
        return this.parseSwitch(mark);
      case 'case':
      case 'default':
        return this.parseCaseLabel(mark);
      case 'return': {
        this.advance();
        let value: Expression | null = null;
        if (!this.isP(';') && !this.isP('}') && !this.atEof) {
          value = this.parseExpression();
        }
        this.expectSemicolon();
        return this.make<Statement & { kind: 'JumpStatement' }>('JumpStatement', mark, { keyword: 'return', value });
      }
      default:
        this.advance();
        this.expectSemicolon();
        return this.make<Statement & { kind: 'JumpStatement' }>('JumpStatement', mark, { keyword: token.text, value: null });
    }
  }

  private parseParenthesized(): Expression {
    this.expectP('(');
    const expression = this.parseExpression();
    this.expectP(')');
    return expression;
  }

  private parseIf(mark: ReturnType<Parser['mark']>): Statement {
    this.advance();
    const condition = this.parseParenthesized();
    const consequent = this.parseStatement();
    let alternate: Statement | null = null;
    if (this.isKeyword('else')) {
      this.advance();
      alternate = this.parseStatement();
    }
    return this.make<Statement & { kind: 'IfStatement' }>('IfStatement', mark, { condition, consequent, alternate });
  }

  private parseCondition(): Expression | VariableDeclaration {
    if (this.startsDeclaration()) {
      const mark = this.mark();
      const qualifiers = this.parseQualifiers();
      const typeSpec = this.parseTypeSpecifier();
      const declarators = this.parseDeclarators();
      return this.make<VariableDeclaration>('VariableDeclaration', mark, { qualifiers, typeSpec, declarators });
    }
    return this.parseExpression();
  }

  private parseFor(mark: ReturnType<Parser['mark']>): Statement {
    this.advance();
    this.expectP('(');
    this.pushScope();
    let init: (Statement & { kind: 'DeclarationStatement' | 'ExpressionStatement' }) | null = null;
    if (this.isP(';')) {
      this.advance();
    } else if (this.startsDeclaration()) {
      const initMark = this.mark();
      const declaration = this.parseDeclarationOrFunction(false) as VariableDeclaration;
      init = this.make<Statement & { kind: 'DeclarationStatement' }>('DeclarationStatement', initMark, { declaration });
    } else {
      const initMark = this.mark();
      const expression = this.parseExpression();
      this.expectSemicolon();
      init = this.make<Statement & { kind: 'ExpressionStatement' }>('ExpressionStatement', initMark, { expression });
    }
    const condition = this.isP(';') ? null : this.parseCondition();
    this.expectP(';');
    const update = this.isP(')') ? null : this.parseExpression();
    this.expectP(')');
    const body = this.parseStatement();
    this.popScope();
    return this.make<Statement & { kind: 'ForStatement' }>('ForStatement', mark, { init, condition, update, body });
  }

  private parseWhile(mark: ReturnType<Parser['mark']>): Statement {
    this.advance();
    this.expectP('(');
    const condition = this.parseCondition();
    this.expectP(')');
    const body = this.parseStatement();
    return this.make<Statement & { kind: 'WhileStatement' }>('WhileStatement', mark, { condition, body });
  }

  private parseDoWhile(mark: ReturnType<Parser['mark']>): Statement {
    this.advance();
    const body = this.parseStatement();
    if (this.isKeyword('while')) {
      this.advance();
    } else {
      this.reportExpected("'while' after the do body");
    }
    const condition = this.parseParenthesized();
    this.expectSemicolon();
    return this.make<Statement & { kind: 'DoWhileStatement' }>('DoWhileStatement', mark, { body, condition });
  }

  private parseSwitch(mark: ReturnType<Parser['mark']>): Statement {
    this.advance();
    const selector = this.parseParenthesized();
    const body = this.isP('{') ? this.parseCompound() : this.makeEmptyBlock();
    return this.make<Statement & { kind: 'SwitchStatement' }>('SwitchStatement', mark, { selector, body });
  }

  private makeEmptyBlock(): CompoundStatement {
    this.reportExpected("'{' after the switch selector");
    return this.makeMissing<CompoundStatement>('CompoundStatement', { statements: [] });
  }

  private parseCaseLabel(mark: ReturnType<Parser['mark']>): CaseLabel {
    const isDefault = this.advance().text === 'default';
    const test = isDefault ? null : this.parseExpression();
    this.expectP(':', 'after the case label');
    return this.make<CaseLabel>('CaseLabel', mark, { test });
  }
}

/** Parses the (already preprocessed and classified) tokens. */
export function parseTokens(tokens: Token[]): ParseResult {
  const parser = new Parser(tokens);
  const ast = parser.parseTranslationUnit();
  setParents(ast);
  return { ast, diagnostics: parser.diagnosticsList() };
}

export function parsePreprocessed(pre: PreprocessResult): ParseResult {
  return parseTokens(pre.tokens);
}
