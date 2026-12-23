// Canonical printer: AST → GLSL text. Not a formatter (comments and layout are lost) — it exists for round-trip
// tests (`parse(print(parse(src)))` is structurally identical), hover/signature text and debugging.
import type { ArrayDim, Expression, Node, Parameter } from './ast';

class Printer {
  private out = '';
  private level = 0;

  text(): string {
    return this.out;
  }

  private line(text: string): void {
    this.out += `${'  '.repeat(this.level)}${text}\n`;
  }

  /** Prints a declaration/statement list as lines. */
  node(node: Node): void {
    switch (node.kind) {
      case 'TranslationUnit':
        for (const declaration of node.declarations) {
          this.node(declaration);
        }
        break;
      case 'EmptyDeclaration':
      case 'EmptyStatement':
        this.line(';');
        break;
      case 'VariableDeclaration':
        this.line(`${printDeclarationHead(node)};`);
        break;
      case 'InterfaceBlock':
        this.block(`${[...node.qualifiers.map(printAst), node.name.name].join(' ')} {`, node.members.map((member) => `${printFieldHead(member)};`), `}${node.instance ? ` ${printAst(node.instance)}` : ''};`);
        break;
      case 'PrecisionDeclaration':
        this.line(`${printAst(node)};`);
        break;
      case 'FunctionPrototype':
        this.line(`${printAst(node)};`);
        break;
      case 'FunctionDefinition':
        this.line(printAst(node.prototype));
        this.compound(node.body);
        break;
      case 'CompoundStatement':
        this.compound(node);
        break;
      case 'ExpressionStatement':
        this.line(`${printAst(node.expression)};`);
        break;
      case 'DeclarationStatement':
        this.line(`${printAst(node.declaration)};`);
        break;
      case 'IfStatement':
        this.line(`if (${printAst(node.condition)})`);
        this.indented(node.consequent);
        if (node.alternate) {
          this.line('else');
          this.indented(node.alternate);
        }
        break;
      case 'ForStatement': {
        const init = node.init ? `${printAst(node.init.kind === 'DeclarationStatement' ? node.init.declaration : (node.init as { expression: Expression }).expression)};` : ';';
        const condition = node.condition ? printAst(node.condition) : '';
        const update = node.update ? ` ${printAst(node.update)}` : '';
        this.line(`for (${init} ${condition};${update})`);
        this.indented(node.body);
        break;
      }
      case 'WhileStatement':
        this.line(`while (${printAst(node.condition)})`);
        this.indented(node.body);
        break;
      case 'DoWhileStatement':
        this.line('do');
        this.indented(node.body);
        this.line(`while (${printAst(node.condition)});`);
        break;
      case 'SwitchStatement':
        this.line(`switch (${printAst(node.selector)})`);
        this.compound(node.body);
        break;
      case 'CaseLabel':
        this.line(node.test ? `case ${printAst(node.test)}:` : 'default:');
        break;
      case 'JumpStatement':
        this.line(`${node.keyword}${node.value ? ` ${printAst(node.value)}` : ''};`);
        break;
      default:
        this.line(`${printAst(node)};`);
    }
  }

  private indented(node: Node): void {
    if (node.kind === 'CompoundStatement') {
      this.compound(node);
      return;
    }
    this.level++;
    this.node(node);
    this.level--;
  }

  private compound(node: Node & { kind: 'CompoundStatement' }): void {
    this.line('{');
    this.level++;
    for (const statement of node.statements) {
      this.node(statement);
    }
    this.level--;
    this.line('}');
  }

  private block(open: string, members: string[], close: string): void {
    this.line(open);
    this.level++;
    for (const member of members) {
      this.line(member);
    }
    this.level--;
    this.line(close);
  }
}

function printDims(dims: ArrayDim[]): string {
  return dims.map((dim) => `[${dim.size ? printAst(dim.size) : ''}]`).join('');
}

function printFieldHead(node: { qualifiers: Node[]; typeSpec: Node | null; declarators: Node[] }): string {
  const parts = [...node.qualifiers.map(printAst)];
  if (node.typeSpec) {
    parts.push(printAst(node.typeSpec));
  }
  const head = parts.join(' ');
  const names = node.declarators.map(printAst).join(', ');
  return names ? `${head} ${names}`.trim() : head;
}

function printDeclarationHead(node: Node & { kind: 'VariableDeclaration' }): string {
  return printFieldHead(node);
}

function printParam(param: Parameter): string {
  const parts = [...param.qualifiers.map(printAst), printAst(param.typeSpec)];
  if (param.name) {
    parts.push(`${param.name.name}${printDims(param.arraySizes)}`);
  }
  return parts.join(' ');
}

/** Prints any node as a single fragment (statements are printed with their line structure). */
export function printAst(node: Node): string {
  switch (node.kind) {
    case 'Qualifier':
      return node.subroutineTypes.length > 0 ? `${node.name}(${node.subroutineTypes.map((type) => type.name).join(', ')})` : node.name;
    case 'LayoutQualifier':
      return `layout(${node.ids.map((id) => (id.value ? `${id.name} = ${printAst(id.value)}` : id.name)).join(', ')})`;
    case 'LayoutId':
      return id(node);
    case 'ArrayDim':
      return printDims([node]);
    case 'TypeSpecifier': {
      const base = node.struct ? printStruct(node.struct) : node.name;
      return `${base}${printDims(node.arraySizes)}`;
    }
    case 'StructSpecifier':
      return printStruct(node);
    case 'FieldDeclaration':
      return `${printFieldHead(node)};`;
    case 'Declarator':
      return `${node.name.name}${printDims(node.arraySizes)}${node.initializer ? ` = ${printAst(node.initializer)}` : ''}`;
    case 'VariableDeclaration':
      return printDeclarationHead(node);
    case 'PrecisionDeclaration':
      return `precision ${node.precision} ${node.typeSpec ? printAst(node.typeSpec) : ''}`.trimEnd();
    case 'Parameter':
      return printParam(node);
    case 'FunctionPrototype':
      return `${[...node.qualifiers.map(printAst), printAst(node.returnType)].join(' ')} ${node.name.name}(${node.params.map(printParam).join(', ')})`;
    case 'Identifier':
      return node.name;
    case 'Literal':
      return node.raw;
    case 'ParenExpression':
      return `(${printAst(node.expression)})`;
    case 'UnaryExpression': {
      const operand = printAst(node.operand);
      if (!node.prefix) {
        return `${operand}${node.operator}`;
      }
      const clash = operand.startsWith(node.operator[0]) && (node.operator === '+' || node.operator === '-' || node.operator === '++' || node.operator === '--');
      return `${node.operator}${clash ? ' ' : ''}${operand}`;
    }
    case 'BinaryExpression':
    case 'AssignmentExpression':
      return `${printAst(node.left)} ${node.operator} ${printAst(node.right)}`;
    case 'ConditionalExpression':
      return `${printAst(node.test)} ? ${printAst(node.consequent)} : ${printAst(node.alternate)}`;
    case 'SequenceExpression':
      return node.expressions.map(printAst).join(', ');
    case 'CallExpression':
      return `${printAst(node.callee)}(${node.args.map(printAst).join(', ')})`;
    case 'MemberExpression':
      return `${printAst(node.object)}.${node.property.name}`;
    case 'IndexExpression':
      return `${printAst(node.object)}[${printAst(node.index)}]`;
    case 'InitializerList':
      return `{${node.elements.map(printAst).join(', ')}}`;
    case 'ErrorNode':
      return '/*error*/';
    default: {
      const printer = new Printer();
      printer.node(node);
      return printer.text().trimEnd();
    }
  }
}

function id(node: Node & { kind: 'LayoutId' }): string {
  return node.value ? `${node.name} = ${printAst(node.value)}` : node.name;
}

function printStruct(node: Node & { kind: 'StructSpecifier' }): string {
  const members = node.members.map((member) => `${printFieldHead(member)};`).join(' ');
  return `struct${node.name ? ` ${node.name.name}` : ''} { ${members} }`;
}

/** Whole-file output: one declaration or statement per line, 2-space indentation. */
export function printProgram(root: Node): string {
  const printer = new Printer();
  printer.node(root);
  return printer.text();
}
