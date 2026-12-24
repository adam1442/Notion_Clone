// State shared by the checker passes.
import type { Expression, Node, TypeSpecifier } from '../ast';
import type { BindResult } from '../binder';
import type { BuiltinOverload } from '../catalog/builtins';
import type { BuiltinVariable } from '../catalog/variables';
import type { Diagnostic, DiagnosticTag, RelatedInformation, Severity } from '../diagnostics';
import type { TextRange } from '../source';
import type { GlslSymbol } from '../symbols';
import type { ShaderTarget } from '../targets';
import type { GType } from '../types/model';
import { diagnosticCatalog } from './catalog';

/** Folded value of a constant expression; vectors and matrices are flattened. */
export type ConstValue = number | boolean | Array<number | boolean>;

export interface ExprInfo {
  type: GType;
  /** Can be assigned to. */
  lvalue: boolean;
  /** Why an otherwise addressable expression cannot be written (`uniform`, `const`, ...). */
  readonlyReason: string | null;
  constant: boolean;
  value?: ConstValue;
  /** Set on swizzle member expressions. */
  swizzle?: boolean;
  builtin?: BuiltinVariable;
}

export interface FunctionSignature {
  params: GType[];
  qualifiers: string[];
  paramNames: string[];
  returnType: GType;
  node: Node;
}

export interface CallInfo {
  name: string;
  kind: 'builtin' | 'user' | 'constructor' | 'length' | 'subroutine';
  builtin?: BuiltinOverload;
  signature?: FunctionSignature;
  params: GType[];
  paramNames: string[];
  returnType: GType;
}

export interface ImplicitConversion {
  node: Expression;
  from: GType;
  to: GType;
}

export interface ResourceUse {
  name: string;
  set: number;
  binding: number;
  count: number;
  kind: 'uniform-block' | 'buffer-block' | 'sampler' | 'image' | 'atomic' | 'other';
  range: TextRange;
  fileId: number;
}

export interface ReportExtra {
  severity?: Severity;
  tags?: DiagnosticTag[];
  related?: RelatedInformation[];
  data?: Readonly<Record<string, string | number>>;
}

export class CheckContext {
  readonly diagnostics: Diagnostic[] = [];
  readonly symbolTypes = new Map<number, GType>();
  /** Extra qualifier names of a symbol (member qualifiers are not on the binder's symbol). */
  readonly symbolQualifiers = new Map<number, Set<string>>();
  readonly constValues = new Map<number, ConstValue>();
  readonly expressions = new Map<number, ExprInfo>();
  readonly calls = new Map<number, CallInfo>();
  readonly conversions: ImplicitConversion[] = [];
  readonly functions = new Map<number, FunctionSignature[]>();
  /** Struct and buffer-reference types by name. */
  readonly namedTypes = new Map<string, GType>();
  /** `TypeSpecifier` / declaration node id → resolved type. */
  readonly nodeTypes = new Map<number, GType>();
  /** Identifier node ids written through an `out`/`inout` argument of a built-in. */
  readonly outArguments = new Set<number>();
  readonly callGraph = new Map<number, Set<number>>();
  readonly resources: ResourceUse[] = [];
  localSize: [number, number, number] | null = null;
  currentFunction: GlslSymbol | null = null;
  private nextStructId = 1;
  private readonly reported = new Set<string>();

  /** Subroutine types by name. */
  readonly subroutines = new Map<string, FunctionSignature>();

  /** Resolves a constructor's type specifier including its array sizes; installed by the checker. */
  typeOfSpecifier: (spec: TypeSpecifier) => GType = () => {
    throw new Error('declaration checker not installed');
  };

  /** Installed by the expression pass (avoids an import cycle between declarations and expressions). */
  expr: (node: Expression, expected?: GType) => ExprInfo = () => {
    throw new Error('expression checker not installed');
  };

  constructor(
    readonly bind: BindResult,
    readonly target: ShaderTarget,
    /** An include fragment or snippet: unknown names are only warnings. */
    readonly lenient: boolean,
  ) {}

  structId(): number {
    return this.nextStructId++;
  }

  report(code: string, message: string, node: { range: TextRange; fileId: number }, extra: ReportExtra = {}): void {
    const key = `${code}:${node.fileId}:${node.range.start}:${node.range.end}`;
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    const severity = extra.severity ?? diagnosticCatalog().get(code)?.severity ?? 'error';
    this.diagnostics.push({ code, message, range: node.range, fileId: node.fileId, ...extra, severity });
  }

  symbolOf(nodeId: number): GlslSymbol | null {
    return this.bind.referenceOfNode.get(nodeId)?.symbol ?? this.bind.symbolOfDeclaration.get(nodeId) ?? null;
  }
}
