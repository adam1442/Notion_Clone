/**
 * Formula language vocabulary (phase 6A). Pure TS: no React, no Dexie.
 *
 * Why an own language instead of `eval` / `new Function` (see ADR-0009 in docs/ARCHITECTURE.md):
 * formulas are user-authored text that is also imported from files. Executing them as JavaScript
 * would be arbitrary-code execution; a small tokenizer -> Pratt parser -> typed AST -> evaluator is
 * total (cannot loop, cannot touch the DOM or storage) and lets us give typed, localized errors
 * with caret positions.
 */

// ---------------------------------------------------------------- static types

export type FType = 'number' | 'string' | 'boolean' | 'date' | 'null' | 'any' | { list: FType };

export const T_NUMBER: FType = 'number';
export const T_STRING: FType = 'string';
export const T_BOOLEAN: FType = 'boolean';
export const T_DATE: FType = 'date';
export const T_NULL: FType = 'null';
export const T_ANY: FType = 'any';
export const listOf = (item: FType): FType => ({ list: item });

export function isList(t: FType): t is { list: FType } {
  return typeof t === 'object';
}

export function typeName(t: FType): string {
  return isList(t) ? `list<${typeName(t.list)}>` : t;
}

export function sameType(a: FType, b: FType): boolean {
  if (isList(a) && isList(b)) return sameType(a.list, b.list);
  return a === b;
}

/** `from` may be used where `to` is expected. `any` and `null` are compatible with everything. */
export function assignable(from: FType, to: FType): boolean {
  if (from === 'any' || to === 'any' || from === 'null') return true;
  if (isList(from) && isList(to)) return assignable(from.list, to.list);
  return from === to;
}

/** Least common type of two branches, or null when they are incompatible. */
export function joinTypes(a: FType, b: FType): FType | null {
  if (a === 'null') return b;
  if (b === 'null') return a;
  if (a === 'any') return b === 'any' ? 'any' : b;
  if (b === 'any') return a;
  if (isList(a) && isList(b)) {
    const item = joinTypes(a.list, b.list);
    return item ? listOf(item) : null;
  }
  return sameType(a, b) ? a : null;
}

// ---------------------------------------------------------------- runtime values

/**
 * A date is a wall-clock instant stored as "UTC milliseconds of the wall-clock fields" so that day
 * arithmetic is exact and DST-free (Daftar dates are calendar facts, see DATA_MODEL.md).
 */
export interface FDate {
  readonly ms: number;
  readonly time: boolean;
}

export type FValue = number | string | boolean | null | FDate | readonly FValue[];

export function isFDate(v: FValue): v is FDate {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ---------------------------------------------------------------- diagnostics

/** Error codes map 1:1 to i18n keys `formula.err.<code>`. */
export type FormulaErrorCode =
  | 'empty'
  | 'unexpectedChar'
  | 'unterminatedString'
  | 'badNumber'
  | 'unexpectedToken'
  | 'unexpectedEnd'
  | 'expectedClose'
  | 'tooDeep'
  | 'unknownFunction'
  | 'unknownProperty'
  | 'unknownVariable'
  | 'propNeedsLiteral'
  | 'arity'
  | 'argType'
  | 'operandType'
  | 'branchMismatch'
  | 'cycle'
  | 'selfReference'
  | 'divZero'
  | 'badArgument'
  | 'badUnit'
  | 'badDate'
  | 'tooLong';

export type ErrorParams = Readonly<Record<string, string | number>>;

export interface FormulaDiagnostic {
  code: FormulaErrorCode;
  params: ErrorParams;
  /** Half-open source range; the UI draws the caret at `start`. */
  start: number;
  end: number;
}

// ---------------------------------------------------------------- AST

interface Span {
  start: number;
  end: number;
}

export type Node = Span &
  (
    | { t: 'num'; v: number }
    | { t: 'str'; v: string }
    | { t: 'bool'; v: boolean }
    | { t: 'null' }
    | { t: 'var'; name: string }
    | { t: 'list'; items: Node[] }
    | { t: 'call'; name: string; args: Node[] }
    | { t: 'un'; op: '-' | 'not'; arg: Node }
    | { t: 'bin'; op: BinOp; l: Node; r: Node }
  );

export type BinOp =
  '+' | '-' | '*' | '/' | '%' | '^' | '==' | '!=' | '<' | '>' | '<=' | '>=' | 'and' | 'or';

/** Longest formula accepted (guards pathological pastes and keeps every stage linear and fast). */
export const MAX_FORMULA_LENGTH = 4000;
