// Binder: scopes, declarations, redeclaration checks and name resolution (syntactic level — no types).
import { childrenOf } from './ast';
import type { Expression, FieldDeclaration, FunctionDefinition, FunctionPrototype, Identifier, InterfaceBlock, Node, StructSpecifier, TranslationUnit, TypeSpecifier, VariableDeclaration } from './ast';
import { printAst } from './astPrinter';
import { Codes, DiagnosticBag } from './diagnostics';
import type { Diagnostic } from './diagnostics';
import { reservedNameKind } from './keywords';
import type { MacroDef } from './macros';
import type { PreprocessResult } from './preprocessor';
import type { TextRange } from './source';
import type { Access, FunctionOverload, GlslSymbol, Reference, Scope, ScopeKind, SymbolKind } from './symbols';

export interface SymbolIndexEntry {
  fileId: number;
  start: number;
  end: number;
  symbol: GlslSymbol;
  isDeclaration: boolean;
  reference: Reference | null;
}

export interface BindResult {
  globalScope: Scope;
  scopes: Scope[];
  symbols: GlslSymbol[];
  references: Reference[];
  /** References the binder could not resolve (undeclared names and built-ins — Agent 07 knows the built-ins). */
  unresolved: Reference[];
  diagnostics: Diagnostic[];
  /** Declaring `Identifier` node id → symbol. */
  symbolOfDeclaration: Map<number, GlslSymbol>;
  /** Using `Identifier` node id → reference. */
  referenceOfNode: Map<number, Reference>;
  macroSymbols: Map<MacroDef, GlslSymbol>;
  index: SymbolIndexEntry[];
  /** Innermost scope containing `offset`. */
  scopeAt(offset: number, fileId?: number): Scope;
  /** Symbols whose declaration name or use covers `offset`, most specific first (a macro use yields the macro and, via the expansion, the symbol it expands to). */
  findSymbolsAt(offset: number, fileId?: number): GlslSymbol[];
  findSymbolAt(offset: number, fileId?: number): GlslSymbol | null;
}

const EXTERNAL_STORAGE = new Set(['in', 'uniform', 'buffer', 'attribute', 'varying']);

function typeText(spec: TypeSpecifier | null, extraDims: Node[] = []): string {
  if (spec === null) {
    return '';
  }
  const dims = [...spec.arraySizes, ...extraDims].map((dim) => (dim.kind === 'ArrayDim' ? `[${dim.size ? printAst(dim.size) : ''}]` : '')).join('');
  return `${spec.struct && !spec.name ? 'struct' : spec.name}${dims}`;
}

class Binder {
  private readonly scopes: Scope[] = [];
  private readonly symbols: GlslSymbol[] = [];
  private readonly references: Reference[] = [];
  private readonly unresolved: Reference[] = [];
  private readonly pendingCalls: Reference[] = [];
  private readonly bag = new DiagnosticBag();
  private readonly symbolOfDeclaration = new Map<number, GlslSymbol>();
  private readonly referenceOfNode = new Map<number, Reference>();
  private readonly macroSymbols = new Map<MacroDef, GlslSymbol>();
  private nextSymbolId = 1;
  private nextReferenceId = 1;
  private nextScopeId = 1;
  private readonly globalScope: Scope;
  private current: Scope;

  constructor(
    private readonly ast: TranslationUnit,
    private readonly pre: PreprocessResult,
  ) {
    this.globalScope = this.createScope('global', null, null);
    this.current = this.globalScope;
  }

  run(): BindResult {
    this.bindMacros();
    for (const declaration of this.ast.declarations) {
      this.visitNode(declaration);
    }
    this.resolveForwardCalls();
    this.reportUnused();
    return this.finish();
  }

  // --- scopes & symbols ---------------------------------------------------------------------------------------------

  private createScope(kind: ScopeKind, parent: Scope | null, node: Node | null): Scope {
    const scope: Scope = { id: this.nextScopeId++, kind, parent, symbols: new Map(), blocks: new Map(), node, children: [] };
    parent?.children.push(scope);
    this.scopes.push(scope);
    return scope;
  }

  private withScope(kind: ScopeKind, node: Node, body: () => void): void {
    const saved = this.current;
    this.current = this.createScope(kind, saved, node);
    try {
      body();
    } finally {
      this.current = saved;
    }
  }

  private lookup(name: string): GlslSymbol | null {
    for (let scope: Scope | null = this.current; scope; scope = scope.parent) {
      const found = scope.symbols.get(name);
      if (found) {
        return found;
      }
    }
    return null;
  }

  private newSymbol(name: string, kind: SymbolKind, scope: Scope, nameRange: TextRange, fileId: number, declaration: Node | null, parent: GlslSymbol | null): GlslSymbol {
    const symbol: GlslSymbol = {
      id: this.nextSymbolId++,
      name,
      kind,
      fileId,
      nameRange,
      declaration,
      scope,
      parent,
      typeName: '',
      qualifiers: [],
      overloads: [],
      members: new Map(),
      references: [],
      reads: 0,
      writes: 0,
      externallyWritten: false,
      shadows: null,
      macro: null,
    };
    this.symbols.push(symbol);
    return symbol;
  }

  /** Declares `name` in `scope` (default: the current scope). Reports redeclarations; never throws. */
  private declare(
    name: Identifier,
    kind: SymbolKind,
    declaration: Node,
    options: { scope?: Scope; parent?: GlslSymbol | null; typeName?: string; qualifiers?: string[] } = {},
  ): GlslSymbol | null {
    if (name.missing || name.name === '') {
      return null;
    }
    const scope = options.scope ?? this.current;
    const symbol = this.newSymbol(name.name, kind, scope, name.range, name.fileId, declaration, options.parent ?? null);
    symbol.typeName = options.typeName ?? '';
    symbol.qualifiers = options.qualifiers ?? [];
    this.symbolOfDeclaration.set(name.id, symbol);
    this.checkReservedName(name, symbol);
    const existing = scope.symbols.get(name.name);
    if (existing) {
      if (!name.name.startsWith('gl_')) {
        this.bag.add(Codes.Redeclaration, 'error', `'${name.name}' is already declared in this scope`, name.fileId, name.range, {
          related: [{ fileId: existing.fileId, range: existing.nameRange, message: 'Previous declaration' }],
        });
      }
      return symbol;
    }
    if (scope.parent) {
      for (let outer: Scope | null = scope.parent; outer; outer = outer.parent) {
        const hidden = outer.symbols.get(name.name);
        if (hidden) {
          symbol.shadows = hidden;
          break;
        }
      }
    }
    scope.symbols.set(name.name, symbol);
    return symbol;
  }

  private checkReservedName(name: Identifier, symbol: GlslSymbol): void {
    const reserved = reservedNameKind(name.name);
    if (reserved === 'gl-prefix') {
      const redeclaresBuiltIn = symbol.qualifiers.some((qualifier) => EXTERNAL_STORAGE.has(qualifier) || qualifier === 'out' || qualifier === 'layout' || qualifier === 'inout');
      if (!redeclaresBuiltIn && symbol.kind !== 'structMember' && symbol.kind !== 'blockMember') {
        this.bag.error(Codes.ReservedGlName, `Names starting with 'gl_' are reserved ('${name.name}')`, name.fileId, name.range);
      }
    } else if (reserved === 'double-underscore') {
      this.bag.warning(Codes.ReservedDoubleUnderscore, `Names containing '__' are reserved ('${name.name}')`, name.fileId, name.range);
    }
  }

  // --- macros -------------------------------------------------------------------------------------------------------

  private bindMacros(): void {
    for (const definition of this.pre.macroDefinitions) {
      const symbol = this.newSymbol(definition.name, 'macro', this.globalScope, definition.nameRange, definition.fileId, null, null);
      symbol.macro = definition;
      symbol.typeName = definition.params ? `macro(${definition.params.join(', ')})` : 'macro';
      this.macroSymbols.set(definition, symbol);
    }
    for (const use of this.pre.macroUses) {
      const symbol = this.macroSymbols.get(use.definition);
      if (!symbol) {
        continue;
      }
      const reference: Reference = {
        id: this.nextReferenceId++,
        name: use.name,
        node: null,
        fileId: use.fileId,
        range: use.range,
        access: use.definition.params ? 'call' : 'read',
        symbol,
        viaMacro: null,
        forwardReference: false,
      };
      symbol.references.push(reference);
      symbol.reads++;
      this.references.push(reference);
    }
  }

  // --- references ---------------------------------------------------------------------------------------------------

  private reference(node: Identifier, access: Access, symbol: GlslSymbol | null): Reference {
    const reference: Reference = {
      id: this.nextReferenceId++,
      name: node.name,
      node,
      fileId: node.fileId,
      range: node.range,
      access,
      symbol,
      viaMacro: node.viaMacro ?? null,
      forwardReference: false,
    };
    this.references.push(reference);
    this.referenceOfNode.set(node.id, reference);
    if (symbol) {
      symbol.references.push(reference);
      if (access === 'read' || access === 'readwrite') {
        symbol.reads++;
      }
      if (access === 'write' || access === 'readwrite') {
        symbol.writes++;
      }
    } else {
      this.unresolved.push(reference);
      if (access === 'call') {
        this.pendingCalls.push(reference);
      }
    }
    return reference;
  }

  private resolveForwardCalls(): void {
    for (const reference of this.pendingCalls) {
      const symbol = this.globalScope.symbols.get(reference.name);
      if (symbol && (symbol.kind === 'function' || symbol.kind === 'struct')) {
        reference.symbol = symbol;
        reference.forwardReference = true;
        symbol.references.push(reference);
        symbol.reads++;
        this.unresolved.splice(this.unresolved.indexOf(reference), 1);
      }
    }
  }

  // --- declarations -------------------------------------------------------------------------------------------------

  private visitTypeSpec(spec: TypeSpecifier | null): void {
    if (spec === null) {
      return;
    }
    if (spec.struct) {
      this.declareStruct(spec.struct);
    } else if (!spec.builtin && spec.name) {
      const symbol = this.lookup(spec.name);
      const found = symbol && symbol.kind === 'struct' ? symbol : null;
      const identifier = { name: spec.name, id: spec.id, range: spec.range, fileId: spec.fileId, kind: 'Identifier', missing: false, parent: spec.parent } as Identifier;
      this.reference(identifier, 'type', found);
    }
    for (const dim of spec.arraySizes) {
      if (dim.size) {
        this.visitExpr(dim.size, 'read');
      }
    }
  }

  private visitQualifiers(qualifiers: Node[]): void {
    for (const qualifier of qualifiers) {
      if (qualifier.kind === 'LayoutQualifier') {
        for (const layoutId of qualifier.ids) {
          if (layoutId.value) {
            this.visitExpr(layoutId.value, 'read');
          }
        }
      }
    }
  }

  private qualifierNames(qualifiers: Node[]): string[] {
    return qualifiers.map((qualifier) => (qualifier.kind === 'Qualifier' ? qualifier.name : 'layout'));
  }

  private declareStruct(spec: StructSpecifier): GlslSymbol | null {
    const memberScope = this.createScope('struct', this.current, spec);
    let symbol: GlslSymbol | null = null;
    if (spec.name) {
      symbol = this.declare(spec.name, 'struct', spec, { typeName: spec.name.name });
    }
    this.declareMembers(spec.members, memberScope, symbol);
    return symbol;
  }

  private declareMembers(members: FieldDeclaration[], scope: Scope, owner: GlslSymbol | null): void {
    for (const member of members) {
      this.visitQualifiers(member.qualifiers);
      this.visitTypeSpec(member.typeSpec);
      const qualifiers = this.qualifierNames(member.qualifiers);
      for (const declarator of member.declarators) {
        for (const dim of declarator.arraySizes) {
          if (dim.size) {
            this.visitExpr(dim.size, 'read');
          }
        }
        const symbol = this.declare(declarator.name, 'structMember', declarator, { scope, parent: owner, typeName: typeText(member.typeSpec, declarator.arraySizes), qualifiers });
        if (symbol && owner) {
          owner.members.set(symbol.name, symbol);
        }
      }
    }
  }

  private visitVariableDeclaration(node: VariableDeclaration): void {
    this.visitQualifiers(node.qualifiers);
    const qualifiers = this.qualifierNames(node.qualifiers);
    if (node.typeSpec === null) {
      // `invariant gl_Position;` — the names refer to existing declarations.
      for (const declarator of node.declarators) {
        this.reference(declarator.name, 'read', this.lookup(declarator.name.name));
      }
      return;
    }
    this.visitTypeSpec(node.typeSpec);
    const isConstant = qualifiers.includes('const');
    const external = qualifiers.some((qualifier) => EXTERNAL_STORAGE.has(qualifier));
    for (const declarator of node.declarators) {
      for (const dim of declarator.arraySizes) {
        if (dim.size) {
          this.visitExpr(dim.size, 'read');
        }
      }
      // The scope of a name starts *after* its initializer: `float x = x;` reads an outer x.
      if (declarator.initializer) {
        this.visitExpr(declarator.initializer, 'read');
      }
      const symbol = this.declare(declarator.name, isConstant ? 'constant' : 'variable', declarator, {
        typeName: typeText(node.typeSpec, declarator.arraySizes),
        qualifiers,
      });
      if (symbol) {
        symbol.externallyWritten = external;
        if (declarator.initializer) {
          symbol.writes++;
        }
      }
    }
  }

  private visitInterfaceBlock(node: InterfaceBlock): void {
    this.visitQualifiers(node.qualifiers);
    const qualifiers = this.qualifierNames(node.qualifiers);
    const blockSymbol = this.newSymbol(node.name.name, 'interfaceBlock', this.current, node.name.range, node.name.fileId, node, null);
    blockSymbol.typeName = node.name.name;
    blockSymbol.qualifiers = qualifiers;
    this.symbolOfDeclaration.set(node.name.id, blockSymbol);
    if (this.current.blocks.has(node.name.name)) {
      const previous = this.current.blocks.get(node.name.name) as GlslSymbol;
      this.bag.add(Codes.Redeclaration, 'error', `Interface block '${node.name.name}' is already declared`, node.name.fileId, node.name.range, {
        related: [{ fileId: previous.fileId, range: previous.nameRange, message: 'Previous declaration' }],
      });
    } else {
      this.current.blocks.set(node.name.name, blockSymbol);
    }
    blockSymbol.externallyWritten = true;
    if (node.instance) {
      const memberScope = this.createScope('struct', this.current, node);
      this.declareMembers(node.members, memberScope, blockSymbol);
      for (const dim of node.instance.arraySizes) {
        if (dim.size) {
          this.visitExpr(dim.size, 'read');
        }
      }
      const instance = this.declare(node.instance.name, 'variable', node.instance, {
        typeName: `${node.name.name}${node.instance.arraySizes.map((dim) => `[${dim.size ? printAst(dim.size) : ''}]`).join('')}`,
        qualifiers,
      });
      if (instance) {
        instance.externallyWritten = true;
      }
      return;
    }
    // Unnamed block: the members are ordinary names of the enclosing scope.
    for (const member of node.members) {
      this.visitQualifiers(member.qualifiers);
      this.visitTypeSpec(member.typeSpec);
      for (const declarator of member.declarators) {
        for (const dim of declarator.arraySizes) {
          if (dim.size) {
            this.visitExpr(dim.size, 'read');
          }
        }
        const symbol = this.declare(declarator.name, 'blockMember', declarator, {
          parent: blockSymbol,
          typeName: typeText(member.typeSpec, declarator.arraySizes),
          qualifiers,
        });
        if (symbol) {
          symbol.externallyWritten = true;
          blockSymbol.members.set(symbol.name, symbol);
        }
      }
    }
  }

  private signatureOf(prototype: FunctionPrototype): string {
    return `(${prototype.params.map((param) => typeText(param.typeSpec, param.arraySizes)).join(',')})`;
  }

  private visitFunction(prototype: FunctionPrototype, definition: FunctionDefinition | null): void {
    this.visitQualifiers(prototype.qualifiers);
    this.visitTypeSpec(prototype.returnType);
    const name = prototype.name;
    const signature = this.signatureOf(prototype);
    const parameterQualifiers = prototype.params.map((param) => this.qualifierNames(param.qualifiers).join(' '));
    let symbol = this.globalScope.symbols.get(name.name) ?? null;
    if (symbol && symbol.kind !== 'function') {
      this.bag.add(Codes.Redeclaration, 'error', `'${name.name}' is already declared as a ${symbol.kind}`, name.fileId, name.range, {
        related: [{ fileId: symbol.fileId, range: symbol.nameRange, message: 'Previous declaration' }],
      });
      symbol = null;
    }
    if (symbol === null) {
      symbol = this.newSymbol(name.name, 'function', this.globalScope, name.range, name.fileId, definition ?? prototype, null);
      symbol.typeName = typeText(prototype.returnType);
      if (!this.globalScope.symbols.has(name.name)) {
        this.globalScope.symbols.set(name.name, symbol);
        this.checkReservedName(name, symbol);
      }
    }
    this.symbolOfDeclaration.set(name.id, symbol);
    let overload: FunctionOverload | undefined = symbol.overloads.find((entry) => entry.signature === signature);
    if (overload === undefined) {
      overload = { signature, prototype: definition ? null : prototype, definition, parameterQualifiers };
      symbol.overloads.push(overload);
    } else if (definition) {
      if (overload.definition) {
        this.bag.add(Codes.FunctionRedefinition, 'error', `Function '${name.name}${signature}' is already defined`, name.fileId, name.range, {
          related: [{ fileId: overload.definition.fileId, range: overload.definition.prototype.name.range, message: 'Previous definition' }],
        });
      } else {
        overload.definition = definition;
      }
    } else if (overload.prototype === null) {
      overload.prototype = prototype;
    }
    if (definition === null) {
      for (const param of prototype.params) {
        this.visitTypeSpec(param.typeSpec);
      }
      return;
    }
    const functionScope = this.createScope('function', this.current, definition);
    const saved = this.current;
    this.current = functionScope;
    for (const param of prototype.params) {
      this.visitQualifiers(param.qualifiers);
      this.visitTypeSpec(param.typeSpec);
      if (param.name) {
        const parameter = this.declare(param.name, 'parameter', param, {
          typeName: typeText(param.typeSpec, param.arraySizes),
          qualifiers: this.qualifierNames(param.qualifiers),
        });
        if (parameter) {
          parameter.externallyWritten = true;
        }
      }
    }
    // The body shares the parameter scope: redeclaring a parameter at the top of the body is an error.
    for (const statement of definition.body.statements) {
      this.visitNode(statement);
    }
    this.current = saved;
  }

  // --- statements ---------------------------------------------------------------------------------------------------

  private visitNode(node: Node): void {
    switch (node.kind) {
      case 'VariableDeclaration':
        this.visitVariableDeclaration(node);
        break;
      case 'InterfaceBlock':
        this.visitInterfaceBlock(node);
        break;
      case 'PrecisionDeclaration':
        this.visitTypeSpec(node.typeSpec);
        break;
      case 'FunctionPrototype':
        this.visitFunction(node, null);
        break;
      case 'FunctionDefinition':
        this.visitFunction(node.prototype, node);
        break;
      case 'CompoundStatement':
        this.withScope('block', node, () => {
          for (const statement of node.statements) {
            this.visitNode(statement);
          }
        });
        break;
      case 'ExpressionStatement':
        this.visitExpr(node.expression, 'read');
        break;
      case 'DeclarationStatement':
        this.visitNode(node.declaration);
        break;
      case 'IfStatement':
        this.visitExpr(node.condition, 'read');
        this.visitNode(node.consequent);
        if (node.alternate) {
          this.visitNode(node.alternate);
        }
        break;
      case 'ForStatement':
        this.withScope('for', node, () => {
          if (node.init) {
            this.visitNode(node.init);
          }
          if (node.condition) {
            this.visitCondition(node.condition);
          }
          if (node.update) {
            this.visitExpr(node.update, 'read');
          }
          this.visitNode(node.body);
        });
        break;
      case 'WhileStatement':
        this.withScope('for', node, () => {
          this.visitCondition(node.condition);
          this.visitNode(node.body);
        });
        break;
      case 'DoWhileStatement':
        this.visitNode(node.body);
        this.visitExpr(node.condition, 'read');
        break;
      case 'SwitchStatement':
        this.visitExpr(node.selector, 'read');
        this.visitNode(node.body);
        break;
      case 'CaseLabel':
        if (node.test) {
          this.visitExpr(node.test, 'read');
        }
        break;
      case 'JumpStatement':
        if (node.value) {
          this.visitExpr(node.value, 'read');
        }
        break;
      case 'EmptyStatement':
      case 'EmptyDeclaration':
        break;
      default:
        this.visitExpr(node as Expression, 'read');
    }
  }

  private visitCondition(condition: Expression | VariableDeclaration): void {
    if (condition.kind === 'VariableDeclaration') {
      this.visitVariableDeclaration(condition);
    } else {
      this.visitExpr(condition, 'read');
    }
  }

  // --- expressions --------------------------------------------------------------------------------------------------

  private expressionDepth = 0;

  private visitExpr(node: Expression | TypeSpecifier, access: Access): void {
    // Absurdly deep expressions (generated code, fuzzing) are not descended into any further.
    if (this.expressionDepth > 2500) {
      return;
    }
    this.expressionDepth++;
    try {
      this.visitExprInner(node, access);
    } finally {
      this.expressionDepth--;
    }
  }

  private visitExprInner(node: Expression | TypeSpecifier, access: Access): void {
    switch (node.kind) {
      case 'Identifier':
        if (!node.missing) {
          this.reference(node, access, this.lookup(node.name));
        }
        break;
      case 'ParenExpression':
        this.visitExpr(node.expression, access);
        break;
      case 'UnaryExpression':
        this.visitExpr(node.operand, node.operator === '++' || node.operator === '--' ? 'readwrite' : 'read');
        break;
      case 'BinaryExpression':
        this.visitExpr(node.left, 'read');
        this.visitExpr(node.right, 'read');
        break;
      case 'AssignmentExpression':
        this.visitExpr(node.left, node.operator === '=' ? 'write' : 'readwrite');
        this.visitExpr(node.right, 'read');
        break;
      case 'ConditionalExpression':
        this.visitExpr(node.test, 'read');
        this.visitExpr(node.consequent, 'read');
        this.visitExpr(node.alternate, 'read');
        break;
      case 'SequenceExpression':
        node.expressions.forEach((expression) => this.visitExpr(expression, 'read'));
        break;
      case 'CallExpression':
        this.visitCall(node);
        break;
      case 'MemberExpression':
        this.visitExpr(node.object, access);
        break;
      case 'IndexExpression':
        this.visitExpr(node.object, access);
        this.visitExpr(node.index, 'read');
        break;
      case 'InitializerList':
        node.elements.forEach((element) => this.visitExpr(element, 'read'));
        break;
      case 'TypeSpecifier':
        this.visitTypeSpec(node);
        break;
      default:
        break;
    }
  }

  private visitCall(node: Expression & { kind: 'CallExpression' }): void {
    let callee: GlslSymbol | null = null;
    const target = node.callee;
    if (target.kind === 'Identifier') {
      callee = this.lookup(target.name);
      this.reference(target, 'call', callee);
    } else if (target.kind === 'TypeSpecifier') {
      this.visitTypeSpec(target);
    } else {
      this.visitExpr(target, 'read');
    }
    node.args.forEach((argument, index) => this.visitExpr(argument, this.argumentAccess(callee, index, node.args.length)));
  }

  /** `out`/`inout` parameters of user functions make the argument a write (built-ins: Agent 07). */
  private argumentAccess(callee: GlslSymbol | null, index: number, count: number): Access {
    if (callee === null || callee.kind !== 'function') {
      return 'read';
    }
    let access: Access = 'read';
    for (const overload of callee.overloads) {
      if (overload.parameterQualifiers.length !== count) {
        continue;
      }
      const qualifiers = overload.parameterQualifiers[index].split(' ');
      if (qualifiers.includes('inout')) {
        return 'readwrite';
      }
      if (qualifiers.includes('out')) {
        access = 'write';
      }
    }
    return access;
  }

  // --- diagnostics --------------------------------------------------------------------------------------------------

  private reportUnused(): void {
    for (const symbol of this.symbols) {
      if ((symbol.kind !== 'variable' && symbol.kind !== 'constant') || symbol.externallyWritten) {
        continue;
      }
      const isLocal = symbol.scope.kind !== 'global';
      const plainGlobal = symbol.qualifiers.every((qualifier) => qualifier === 'const' || qualifier === 'static');
      if (!isLocal && !plainGlobal) {
        continue;
      }
      const declarator = symbol.declaration;
      if (declarator && declarator.kind === 'Declarator' && declarator.name.viaMacro) {
        continue;
      }
      if (symbol.references.length === 0) {
        this.bag.add(Codes.UnusedSymbol, 'hint', `'${symbol.name}' is declared but never used`, symbol.fileId, symbol.nameRange, { tags: ['unnecessary'] });
      } else if (symbol.reads === 0 && symbol.writes > 0) {
        this.bag.add(Codes.WrittenNeverRead, 'hint', `'${symbol.name}' is assigned but its value is never used`, symbol.fileId, symbol.nameRange, { tags: ['unnecessary'] });
      }
    }
  }

  // --- result -------------------------------------------------------------------------------------------------------

  private finish(): BindResult {
    const index: SymbolIndexEntry[] = [];
    for (const symbol of this.symbols) {
      if (symbol.nameRange.end > symbol.nameRange.start) {
        index.push({ fileId: symbol.fileId, start: symbol.nameRange.start, end: symbol.nameRange.end, symbol, isDeclaration: true, reference: null });
      }
    }
    for (const reference of this.references) {
      if (reference.symbol) {
        index.push({ fileId: reference.fileId, start: reference.range.start, end: reference.range.end, symbol: reference.symbol, isDeclaration: false, reference });
      }
    }
    const scopes = this.scopes;
    const globalScope = this.globalScope;
    const findSymbolsAt = (offset: number, fileId = 0): GlslSymbol[] => {
      const hits = index.filter((entry) => entry.fileId === fileId && entry.start <= offset && offset <= entry.end);
      hits.sort((a, b) => a.end - a.start - (b.end - b.start));
      const seen = new Set<GlslSymbol>();
      const result: GlslSymbol[] = [];
      for (const hit of hits) {
        if (!seen.has(hit.symbol)) {
          seen.add(hit.symbol);
          result.push(hit.symbol);
        }
      }
      return result;
    };
    return {
      globalScope,
      scopes,
      symbols: this.symbols,
      references: this.references,
      unresolved: this.unresolved,
      diagnostics: this.bag.items,
      symbolOfDeclaration: this.symbolOfDeclaration,
      referenceOfNode: this.referenceOfNode,
      macroSymbols: this.macroSymbols,
      index,
      scopeAt(offset: number, fileId = 0): Scope {
        let best: Scope = globalScope;
        const descend = (scope: Scope): void => {
          for (const child of scope.children) {
            const node = child.node;
            if (node && node.fileId === fileId && node.range.start <= offset && offset <= node.range.end) {
              best = child;
              descend(child);
              return;
            }
          }
        };
        descend(globalScope);
        return best;
      },
      findSymbolsAt,
      findSymbolAt: (offset: number, fileId = 0) => findSymbolsAt(offset, fileId)[0] ?? null,
    };
  }
}

export function bind(ast: TranslationUnit, pre: PreprocessResult): BindResult {
  return new Binder(ast, pre).run();
}

export { childrenOf };
