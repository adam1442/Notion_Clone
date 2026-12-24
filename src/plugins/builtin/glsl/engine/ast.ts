// The GLSL syntax tree. Every node has a stable id (creation order, deterministic for the same input), a range,
// the id of the file the range belongs to, and a parent link (set once after parsing).
import type { TextRange } from './source';

export interface NodeBase {
  id: number;
  range: TextRange;
  fileId: number;
  parent: Node | null;
}

export interface TranslationUnit extends NodeBase {
  kind: 'TranslationUnit';
  declarations: Node[];
}
export interface EmptyDeclaration extends NodeBase {
  kind: 'EmptyDeclaration';
}

// --- declarations ---------------------------------------------------------------------------------------------------

export interface Qualifier extends NodeBase {
  kind: 'Qualifier';
  name: string;
  /** Qualifier family, same strings as the keyword categories (`storage`, `memory`, `interpolation`, ...). */
  category: string;
  /** `subroutine(type1, type2)` type list. */
  subroutineTypes: Identifier[];
}
export interface LayoutQualifier extends NodeBase {
  kind: 'LayoutQualifier';
  ids: LayoutId[];
}
export interface LayoutId extends NodeBase {
  kind: 'LayoutId';
  name: string;
  value: Expression | null;
}
export type AnyQualifier = Qualifier | LayoutQualifier;

export interface ArrayDim extends NodeBase {
  kind: 'ArrayDim';
  /** `null` for an unsized dimension `[]`. */
  size: Expression | null;
}
export interface TypeSpecifier extends NodeBase {
  kind: 'TypeSpecifier';
  /** Builtin type keyword, user type name, or the struct's name (empty for an anonymous struct). */
  name: string;
  builtin: boolean;
  struct: StructSpecifier | null;
  arraySizes: ArrayDim[];
}
export interface StructSpecifier extends NodeBase {
  kind: 'StructSpecifier';
  name: Identifier | null;
  members: FieldDeclaration[];
}
export interface FieldDeclaration extends NodeBase {
  kind: 'FieldDeclaration';
  qualifiers: AnyQualifier[];
  typeSpec: TypeSpecifier;
  declarators: Declarator[];
}
export interface Declarator extends NodeBase {
  kind: 'Declarator';
  name: Identifier;
  arraySizes: ArrayDim[];
  initializer: Expression | null;
}
/** `float a, b = 1.0;`, `struct S {...};`, `layout(...) in;` (typeSpec null), `invariant gl_Position;` (typeSpec null). */
export interface VariableDeclaration extends NodeBase {
  kind: 'VariableDeclaration';
  qualifiers: AnyQualifier[];
  typeSpec: TypeSpecifier | null;
  declarators: Declarator[];
}
export interface InterfaceBlock extends NodeBase {
  kind: 'InterfaceBlock';
  qualifiers: AnyQualifier[];
  name: Identifier;
  members: FieldDeclaration[];
  /** `} instance[N];` — null for an unnamed (global-scope) block. */
  instance: Declarator | null;
}
export interface PrecisionDeclaration extends NodeBase {
  kind: 'PrecisionDeclaration';
  precision: string;
  typeSpec: TypeSpecifier | null;
}
export interface Parameter extends NodeBase {
  kind: 'Parameter';
  qualifiers: AnyQualifier[];
  typeSpec: TypeSpecifier;
  name: Identifier | null;
  arraySizes: ArrayDim[];
}
export interface FunctionPrototype extends NodeBase {
  kind: 'FunctionPrototype';
  qualifiers: AnyQualifier[];
  returnType: TypeSpecifier;
  name: Identifier;
  params: Parameter[];
}
export interface FunctionDefinition extends NodeBase {
  kind: 'FunctionDefinition';
  prototype: FunctionPrototype;
  body: CompoundStatement;
}

// --- statements -----------------------------------------------------------------------------------------------------

export interface CompoundStatement extends NodeBase {
  kind: 'CompoundStatement';
  statements: Node[];
}
export interface ExpressionStatement extends NodeBase {
  kind: 'ExpressionStatement';
  expression: Expression;
}
export interface EmptyStatement extends NodeBase {
  kind: 'EmptyStatement';
}
export interface DeclarationStatement extends NodeBase {
  kind: 'DeclarationStatement';
  declaration: VariableDeclaration | PrecisionDeclaration;
}
export interface IfStatement extends NodeBase {
  kind: 'IfStatement';
  condition: Expression;
  consequent: Node;
  alternate: Node | null;
}
export interface ForStatement extends NodeBase {
  kind: 'ForStatement';
  init: DeclarationStatement | ExpressionStatement | EmptyStatement | null;
  condition: Expression | VariableDeclaration | null;
  update: Expression | null;
  body: Node;
}
export interface WhileStatement extends NodeBase {
  kind: 'WhileStatement';
  condition: Expression | VariableDeclaration;
  body: Node;
}
export interface DoWhileStatement extends NodeBase {
  kind: 'DoWhileStatement';
  body: Node;
  condition: Expression;
}
export interface SwitchStatement extends NodeBase {
  kind: 'SwitchStatement';
  selector: Expression;
  body: CompoundStatement;
}
export interface CaseLabel extends NodeBase {
  kind: 'CaseLabel';
  /** `null` for `default:`. */
  test: Expression | null;
}
export interface JumpStatement extends NodeBase {
  kind: 'JumpStatement';
  keyword: string;
  value: Expression | null;
}

// --- expressions ----------------------------------------------------------------------------------------------------

export interface Identifier extends NodeBase {
  kind: 'Identifier';
  name: string;
  /** Synthesised placeholder for a name that is missing in the source (`a.` while typing). */
  missing: boolean;
  /** Name of the innermost macro whose expansion produced this identifier (not part of `structure()`). */
  viaMacro?: string | null;
}
export type LiteralType = 'int' | 'uint' | 'int64' | 'uint64' | 'float' | 'double' | 'float16' | 'bool';
export interface Literal extends NodeBase {
  kind: 'Literal';
  literalType: LiteralType;
  raw: string;
  value: number | bigint | boolean;
}
export interface ParenExpression extends NodeBase {
  kind: 'ParenExpression';
  expression: Expression;
}
export interface UnaryExpression extends NodeBase {
  kind: 'UnaryExpression';
  operator: string;
  prefix: boolean;
  operand: Expression;
}
export interface BinaryExpression extends NodeBase {
  kind: 'BinaryExpression';
  operator: string;
  left: Expression;
  right: Expression;
}
export interface AssignmentExpression extends NodeBase {
  kind: 'AssignmentExpression';
  operator: string;
  left: Expression;
  right: Expression;
}
export interface ConditionalExpression extends NodeBase {
  kind: 'ConditionalExpression';
  test: Expression;
  consequent: Expression;
  alternate: Expression;
}
export interface SequenceExpression extends NodeBase {
  kind: 'SequenceExpression';
  expressions: Expression[];
}
export interface CallExpression extends NodeBase {
  kind: 'CallExpression';
  /** An identifier (function or struct constructor), a type (builtin / array constructor) or a member (`a.length()`). */
  callee: Expression | TypeSpecifier;
  args: Expression[];
  isConstructor: boolean;
}
export interface MemberExpression extends NodeBase {
  kind: 'MemberExpression';
  object: Expression;
  property: Identifier;
}
export interface IndexExpression extends NodeBase {
  kind: 'IndexExpression';
  object: Expression;
  index: Expression;
}
export interface InitializerList extends NodeBase {
  kind: 'InitializerList';
  elements: Expression[];
}
export interface ErrorNode extends NodeBase {
  kind: 'ErrorNode';
  message: string;
  /** Source text that was skipped to recover (if any). */
  skipped: string;
}

export type Expression =
  | Identifier
  | Literal
  | ParenExpression
  | UnaryExpression
  | BinaryExpression
  | AssignmentExpression
  | ConditionalExpression
  | SequenceExpression
  | CallExpression
  | MemberExpression
  | IndexExpression
  | InitializerList
  | ErrorNode;

export type Statement =
  | CompoundStatement
  | ExpressionStatement
  | EmptyStatement
  | DeclarationStatement
  | IfStatement
  | ForStatement
  | WhileStatement
  | DoWhileStatement
  | SwitchStatement
  | CaseLabel
  | JumpStatement;

export type Node =
  | TranslationUnit
  | EmptyDeclaration
  | Qualifier
  | LayoutQualifier
  | LayoutId
  | ArrayDim
  | TypeSpecifier
  | StructSpecifier
  | FieldDeclaration
  | Declarator
  | VariableDeclaration
  | InterfaceBlock
  | PrecisionDeclaration
  | Parameter
  | FunctionPrototype
  | FunctionDefinition
  | Statement
  | Expression;

export type NodeKind = Node['kind'];

/** Child properties of every node kind, in source order. Drives the walker, parent links, printer-independent dumps. */
export const CHILD_KEYS: { readonly [K in NodeKind]: readonly string[] } = {
  TranslationUnit: ['declarations'],
  EmptyDeclaration: [],
  Qualifier: ['subroutineTypes'],
  LayoutQualifier: ['ids'],
  LayoutId: ['value'],
  ArrayDim: ['size'],
  TypeSpecifier: ['struct', 'arraySizes'],
  StructSpecifier: ['name', 'members'],
  FieldDeclaration: ['qualifiers', 'typeSpec', 'declarators'],
  Declarator: ['name', 'arraySizes', 'initializer'],
  VariableDeclaration: ['qualifiers', 'typeSpec', 'declarators'],
  InterfaceBlock: ['qualifiers', 'name', 'members', 'instance'],
  PrecisionDeclaration: ['typeSpec'],
  Parameter: ['qualifiers', 'typeSpec', 'name', 'arraySizes'],
  FunctionPrototype: ['qualifiers', 'returnType', 'name', 'params'],
  FunctionDefinition: ['prototype', 'body'],
  CompoundStatement: ['statements'],
  ExpressionStatement: ['expression'],
  EmptyStatement: [],
  DeclarationStatement: ['declaration'],
  IfStatement: ['condition', 'consequent', 'alternate'],
  ForStatement: ['init', 'condition', 'update', 'body'],
  WhileStatement: ['condition', 'body'],
  DoWhileStatement: ['body', 'condition'],
  SwitchStatement: ['selector', 'body'],
  CaseLabel: ['test'],
  JumpStatement: ['value'],
  Identifier: [],
  Literal: [],
  ParenExpression: ['expression'],
  UnaryExpression: ['operand'],
  BinaryExpression: ['left', 'right'],
  AssignmentExpression: ['left', 'right'],
  ConditionalExpression: ['test', 'consequent', 'alternate'],
  SequenceExpression: ['expressions'],
  CallExpression: ['callee', 'args'],
  MemberExpression: ['object', 'property'],
  IndexExpression: ['object', 'index'],
  InitializerList: ['elements'],
  ErrorNode: [],
};

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && 'kind' in value && 'range' in value;
}

/** Direct children in source order (null/absent children are skipped). */
export function childrenOf(node: Node): Node[] {
  const result: Node[] = [];
  const record = node as unknown as Record<string, unknown>;
  for (const key of CHILD_KEYS[node.kind]) {
    const value = record[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isNode(item)) {
          result.push(item);
        }
      }
    } else if (isNode(value)) {
      result.push(value);
    }
  }
  return result;
}

/** Depth-first, pre-order (iterative, so very deep trees cannot overflow the stack). Return `false` to skip a node's children. */
export function walk(node: Node, visitor: (node: Node) => boolean | void): void {
  const stack: Node[] = [node];
  while (stack.length > 0) {
    const current = stack.pop() as Node;
    if (visitor(current) === false) {
      continue;
    }
    const children = childrenOf(current);
    for (let index = children.length - 1; index >= 0; index--) {
      stack.push(children[index]);
    }
  }
}

export function setParents(root: Node): void {
  root.parent = null;
  const stack: Node[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as Node;
    for (const child of childrenOf(node)) {
      child.parent = node;
      stack.push(child);
    }
  }
}

/** Deepest node of the file `fileId` that contains `offset` (the caret position after the last char counts). */
export function findNodeAt(root: Node, offset: number, fileId = 0): Node | null {
  let best: Node | null = root.fileId === fileId ? root : null;
  let current: Node = root;
  for (;;) {
    const next: Node | undefined = childrenOf(current).find((child) => child.fileId === fileId && child.range.start <= offset && offset <= child.range.end);
    if (next === undefined) {
      return best;
    }
    best = next;
    current = next;
  }
}

/** Position-independent structural dump (kinds and scalar properties only). Used by round-trip tests. */
export function structure(node: Node): string {
  const record = node as unknown as Record<string, unknown>;
  const childKeys = new Set(CHILD_KEYS[node.kind]);
  const scalars: string[] = [];
  for (const key of Object.keys(record).sort()) {
    if (key === 'id' || key === 'viaMacro' || key === 'range' || key === 'fileId' || key === 'parent' || key === 'kind' || childKeys.has(key)) {
      continue;
    }
    const value = record[key];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
      scalars.push(`${key}=${JSON.stringify(typeof value === 'bigint' ? value.toString() : value)}`);
    }
  }
  const parts: string[] = [];
  for (const key of CHILD_KEYS[node.kind]) {
    const value = record[key];
    if (Array.isArray(value)) {
      parts.push(`${key}:[${value.filter(isNode).map(structure).join(' ')}]`);
    } else if (isNode(value)) {
      parts.push(`${key}:${structure(value)}`);
    } else {
      parts.push(`${key}:-`);
    }
  }
  return `(${node.kind}${scalars.length ? ' ' + scalars.join(' ') : ''} ${parts.join(' ')})`;
}

export function countNodes(root: Node): number {
  let count = 0;
  walk(root, () => {
    count++;
  });
  return count;
}
