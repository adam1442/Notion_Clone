// Version dependent type rules: implicit conversions, overload ranking, operators and swizzles.
import type { ShaderTarget } from '../targets';
import { BOOL, ERROR, isError, isIntegerKind, matrix, scalar, typesEqual, vector } from './model';
import type { GType, ScalarKind } from './model';

function has(target: ShaderTarget, ...extensions: string[]): boolean {
  return extensions.some((name) => {
    const behavior = target.extensions.get(name);
    return behavior !== undefined && behavior !== 'disable';
  });
}

const EXPLICIT_TYPES = 'GL_EXT_shader_explicit_arithmetic_types';
const SIZED: Partial<Record<ScalarKind, number>> = { int8: 8, uint8: 8, int16: 16, uint16: 16, int: 32, uint: 32, int64: 64, uint64: 64 };
const FLOAT_WIDTH: Partial<Record<ScalarKind, number>> = { float16: 16, float: 32, double: 64 };

/** Whether `from` converts implicitly to `to` (scalar kinds) under the rules of this version. */
export function scalarConverts(from: ScalarKind, to: ScalarKind, target: ShaderTarget): boolean {
  if (from === to) {
    return true;
  }
  if (from === 'bool' || to === 'bool') {
    return false;
  }
  if (target.api === 'opengles') {
    if (!has(target, 'GL_EXT_shader_implicit_conversions', EXPLICIT_TYPES)) {
      return false;
    }
  } else if (target.version < 120) {
    return false;
  }
  const explicit = [...target.extensions.keys()].some((name) => name.startsWith(EXPLICIT_TYPES) || name === 'GL_NV_gpu_shader5');
  const int64 = explicit || has(target, 'GL_ARB_gpu_shader_int64');
  const fromInt = SIZED[from];
  const toInt = SIZED[to];
  if (fromInt !== undefined && toInt !== undefined) {
    if ((toInt === 64 && !int64) || ((fromInt < 32 || toInt < 32) && !explicit)) {
      return false;
    }
    // Same width: only signed → unsigned (GLSL 4.00). Wider: always.
    if (fromInt === toInt) {
      return from.startsWith('int') && to.startsWith('uint') && (target.version >= 400 || target.api === 'opengles' || has(target, 'GL_ARB_gpu_shader5'));
    }
    return toInt > fromInt;
  }
  const fromFloat = FLOAT_WIDTH[from];
  const toFloat = FLOAT_WIDTH[to];
  if (toFloat !== undefined) {
    if (to === 'double' && !(target.api !== 'opengles' && (target.version >= 400 || has(target, 'GL_ARB_gpu_shader_fp64')))) {
      return false;
    }
    if (fromFloat !== undefined) {
      return toFloat > fromFloat;
    }
    return (fromInt as number) <= toFloat;
  }
  return false;
}

/**
 * 0 = exact, higher = worse, `null` = not convertible. The order follows the overload rules of GLSL 4.60 §6.1:
 * float→double is preferred over other conversions and int→float over int→double.
 */
export function conversionRank(from: GType, to: GType, target: ShaderTarget): number | null {
  if (isError(from) || isError(to) || typesEqual(from, to)) {
    return 0;
  }
  const sameShape =
    (from.kind === 'scalar' && to.kind === 'scalar') ||
    (from.kind === 'vector' && to.kind === 'vector' && from.size === to.size) ||
    (from.kind === 'matrix' && to.kind === 'matrix' && from.cols === to.cols && from.rows === to.rows);
  if (!sameShape) {
    return null;
  }
  const a = (from as { scalar: ScalarKind }).scalar;
  const b = (to as { scalar: ScalarKind }).scalar;
  if (!scalarConverts(a, b, target)) {
    return null;
  }
  if ((a === 'float' && b === 'double') || (a === 'float16' && b === 'float') || (isIntegerKind(a) && (SIZED[a] as number) < 32 && (b === 'int' || b === 'uint'))) {
    return 1;
  }
  if (isIntegerKind(b)) {
    return 2;
  }
  return b === 'double' ? 4 : 3;
}

export function canConvert(from: GType, to: GType, target: ShaderTarget): boolean {
  return conversionRank(from, to, target) !== null;
}

export interface OverloadChoice {
  /** Index of the best candidate, or -1 when nothing matches. */
  index: number;
  ambiguous: boolean;
}

/** Picks the best overload: exact first, otherwise the one no other viable candidate beats argument by argument. */
export function resolveOverload(candidates: ReadonlyArray<readonly GType[]>, args: readonly GType[], target: ShaderTarget): OverloadChoice {
  const viable: Array<{ index: number; ranks: number[] }> = [];
  candidates.forEach((params, index) => {
    if (params.length !== args.length) {
      return;
    }
    const ranks: number[] = [];
    for (let i = 0; i < args.length; i++) {
      const rank = conversionRank(args[i], params[i], target);
      if (rank === null) {
        return;
      }
      ranks.push(rank);
    }
    viable.push({ index, ranks });
  });
  if (viable.length === 0) {
    return { index: -1, ambiguous: false };
  }
  const better = (a: number[], b: number[]): boolean => a.every((rank, i) => rank <= b[i]) && a.some((rank, i) => rank < b[i]);
  const best = viable.filter((candidate) => !viable.some((other) => better(other.ranks, candidate.ranks)));
  const first = best[0];
  const ambiguous = best.length > 1 && first.ranks.some((rank) => rank !== 0) && !args.some(isError);
  return { index: first.index, ambiguous };
}

/** The type both operands convert to, keeping the shape of each; `null` when the kinds cannot be reconciled. */
function commonKind(a: ScalarKind, b: ScalarKind, target: ShaderTarget): ScalarKind | null {
  if (a === b) {
    return a;
  }
  if (scalarConverts(a, b, target)) {
    return b;
  }
  return scalarConverts(b, a, target) ? a : null;
}

function arithmeticResult(op: string, a: GType, b: GType, target: ShaderTarget): GType | null {
  const numeric = (t: GType): t is Extract<GType, { kind: 'scalar' | 'vector' | 'matrix' }> =>
    (t.kind === 'scalar' || t.kind === 'vector' || t.kind === 'matrix') && t.scalar !== 'bool';
  if (!numeric(a) || !numeric(b)) {
    return null;
  }
  const kind = commonKind(a.scalar, b.scalar, target);
  if (kind === null) {
    return null;
  }
  const withKind = (t: Extract<GType, { kind: 'scalar' | 'vector' | 'matrix' }>): GType =>
    t.kind === 'scalar' ? scalar(kind) : t.kind === 'vector' ? vector(kind, t.size) : matrix(kind, t.cols, t.rows);
  if (a.kind === 'scalar') {
    return withKind(b);
  }
  if (b.kind === 'scalar') {
    return withKind(a);
  }
  if (op === '*') {
    if (a.kind === 'matrix' && b.kind === 'matrix') {
      return a.cols === b.rows ? matrix(kind, b.cols, a.rows) : null;
    }
    if (a.kind === 'matrix' && b.kind === 'vector') {
      return a.cols === b.size ? vector(kind, a.rows) : null;
    }
    if (a.kind === 'vector' && b.kind === 'matrix') {
      return a.size === b.rows ? vector(kind, b.cols) : null;
    }
  }
  if (a.kind === 'vector' && b.kind === 'vector') {
    return a.size === b.size ? vector(kind, a.size) : null;
  }
  if (a.kind === 'matrix' && b.kind === 'matrix') {
    return a.cols === b.cols && a.rows === b.rows ? matrix(kind, a.cols, a.rows) : null;
  }
  return null;
}

/** Result type of `a op b`, or `null` when the operator does not apply. */
export function binaryResult(op: string, a: GType, b: GType, target: ShaderTarget): GType | null {
  if (isError(a) || isError(b)) {
    return ERROR;
  }
  const integerOperand = (t: GType): boolean => (t.kind === 'scalar' || t.kind === 'vector') && isIntegerKind(t.scalar);
  switch (op) {
    case '+':
    case '-':
    case '*':
    case '/':
      return arithmeticResult(op, a, b, target);
    case '%':
      return integerOperand(a) && integerOperand(b) ? arithmeticResult(op, a, b, target) : null;
    case '&':
    case '|':
    case '^':
      return integerOperand(a) && integerOperand(b) ? arithmeticResult(op, a, b, target) : null;
    case '<<':
    case '>>':
      if (!integerOperand(a) || !integerOperand(b) || (a.kind === 'scalar' && b.kind !== 'scalar')) {
        return null;
      }
      return a.kind === 'vector' && b.kind === 'vector' && a.size !== b.size ? null : a;
    case '<':
    case '>':
    case '<=':
    case '>=':
      return a.kind === 'scalar' && b.kind === 'scalar' && a.scalar !== 'bool' && b.scalar !== 'bool' && commonKind(a.scalar, b.scalar, target) ? BOOL : null;
    case '==':
    case '!=':
      if (a.kind === 'opaque' || b.kind === 'opaque' || a.kind === 'void' || b.kind === 'void') {
        return null;
      }
      if ((a.kind === 'array' || a.kind === 'struct') && target.api !== 'opengles' && target.version < 120) {
        return null;
      }
      return canConvert(a, b, target) || canConvert(b, a, target) ? BOOL : null;
    case '&&':
    case '||':
    case '^^':
      return typesEqual(a, BOOL) && typesEqual(b, BOOL) ? BOOL : null;
    default:
      return null;
  }
}

export function unaryResult(op: string, operand: GType): GType | null {
  if (isError(operand)) {
    return ERROR;
  }
  const numeric = (operand.kind === 'scalar' || operand.kind === 'vector' || operand.kind === 'matrix') && operand.scalar !== 'bool';
  switch (op) {
    case '-':
    case '+':
    case '++':
    case '--':
      return numeric ? operand : null;
    case '!':
      return typesEqual(operand, BOOL) ? BOOL : null;
    case '~':
      return (operand.kind === 'scalar' || operand.kind === 'vector') && isIntegerKind(operand.scalar) ? operand : null;
    default:
      return null;
  }
}

export const SWIZZLE_SETS = ['xyzw', 'rgba', 'stpq'] as const;

export type SwizzleCheck = { ok: true; type: GType; indices: number[]; duplicates: boolean } | { ok: false; reason: string };

/** Validates `.xyz` style selection on a scalar (GLSL 4.20) or vector of `size` components. */
export function checkSwizzle(name: string, size: number, kind: ScalarKind): SwizzleCheck {
  if (name.length > 4) {
    return { ok: false, reason: `a swizzle selects at most 4 components, '.${name}' has ${name.length}` };
  }
  const set = SWIZZLE_SETS.find((candidate) => candidate.includes(name[0]));
  if (!set) {
    return { ok: false, reason: `'${name}' is not a swizzle` };
  }
  const indices: number[] = [];
  for (const letter of name) {
    const index = set.indexOf(letter);
    if (index < 0) {
      return { ok: false, reason: `'.${name}' mixes component sets (use only one of xyzw, rgba, stpq)` };
    }
    if (index >= size) {
      return { ok: false, reason: `component '${letter}' is out of range for a ${size}-component value` };
    }
    indices.push(index);
  }
  return { ok: true, type: vector(kind, indices.length), indices, duplicates: new Set(indices).size !== indices.length };
}
