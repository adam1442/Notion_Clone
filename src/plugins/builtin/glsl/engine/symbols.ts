// Symbol table model produced by the binder (syntactic level: no types, only declarations and name resolution).
import type { FunctionDefinition, FunctionPrototype, Identifier, Node } from './ast';
import type { MacroDef } from './macros';
import type { TextRange } from './source';

export type SymbolKind = 'variable' | 'constant' | 'parameter' | 'function' | 'struct' | 'structMember' | 'interfaceBlock' | 'blockMember' | 'macro';
export type ScopeKind = 'global' | 'function' | 'block' | 'for' | 'struct';
export type Access = 'read' | 'write' | 'readwrite' | 'call' | 'type';

export interface FunctionOverload {
  /** Syntactic signature such as `float(vec3,int[2])` (qualifiers omitted). */
  signature: string;
  prototype: FunctionPrototype | null;
  definition: FunctionDefinition | null;
  /** `in` / `out` / `inout` / `const in` ... per parameter. */
  parameterQualifiers: string[];
}

export interface Reference {
  readonly id: number;
  readonly name: string;
  readonly node: Identifier | null;
  readonly fileId: number;
  readonly range: TextRange;
  readonly access: Access;
  /** `null` when the name could not be resolved (undeclared, or a built-in the binder does not know). */
  symbol: GlslSymbol | null;
  /** Innermost macro whose expansion contains this identifier. */
  readonly viaMacro: string | null;
  /** A call that was resolved to a function declared *later* in the file (no prototype). */
  forwardReference: boolean;
}

export interface GlslSymbol {
  readonly id: number;
  readonly name: string;
  readonly kind: SymbolKind;
  readonly fileId: number;
  readonly nameRange: TextRange;
  readonly declaration: Node | null;
  readonly scope: Scope;
  /** For members: the struct / interface block. */
  readonly parent: GlslSymbol | null;
  /** Syntactic type text, e.g. `vec3`, `float[3]`, or the block name for block instances. */
  typeName: string;
  qualifiers: string[];
  overloads: FunctionOverload[];
  members: Map<string, GlslSymbol>;
  references: Reference[];
  reads: number;
  writes: number;
  /** Receives its value from outside (`in`, `uniform`, `buffer`, parameters): never "uninitialised". */
  externallyWritten: boolean;
  /** The declaration of the same name in an enclosing scope that this one hides. */
  shadows: GlslSymbol | null;
  macro: MacroDef | null;
}

export interface Scope {
  readonly id: number;
  readonly kind: ScopeKind;
  readonly parent: Scope | null;
  readonly symbols: Map<string, GlslSymbol>;
  /** Interface block *type* names live in their own namespace. */
  readonly blocks: Map<string, GlslSymbol>;
  readonly node: Node | null;
  readonly children: Scope[];
}
