// Constant folding for array sizes, layout values, case labels and hovers.
import { componentCount, isIntegerKind, scalarOf } from '../types/model';
import type { GType, ScalarKind } from '../types/model';
import type { ConstValue, ExprInfo } from './context';

type Scalar = number | boolean;

function convert(value: Scalar, kind: ScalarKind): Scalar {
  if (kind === 'bool') {
    return Boolean(value);
  }
  const n = Number(value);
  if (kind === 'uint') {
    return Math.trunc(n) >>> 0;
  }
  return isIntegerKind(kind) ? Math.trunc(n) : n;
}

const flat = (value: ConstValue): Scalar[] => (Array.isArray(value) ? value : [value]);

function scalarOperation(op: string, a: Scalar, b: Scalar, kind: ScalarKind): Scalar | undefined {
  const x = Number(a);
  const y = Number(b);
  const integer = isIntegerKind(kind);
  switch (op) {
    case '+':
      return convert(x + y, kind);
    case '-':
      return convert(x - y, kind);
    case '*':
      return integer ? convert(Math.imul(x, y), kind) : x * y;
    case '/':
      return y === 0 ? undefined : convert(x / y, kind);
    case '%':
      return y === 0 ? undefined : x % y;
    case '<<':
      return convert(x << y, kind);
    case '>>':
      return convert(kind === 'uint' ? x >>> y : x >> y, kind);
    case '&':
      return convert(x & y, kind);
    case '|':
      return convert(x | y, kind);
    case '^':
      return convert(x ^ y, kind);
    default:
      return undefined;
  }
}

export function foldBinary(op: string, left: ConstValue | undefined, right: ConstValue | undefined, type: GType): ConstValue | undefined {
  if (left === undefined || right === undefined) {
    return undefined;
  }
  const a = flat(left);
  const b = flat(right);
  const relational: Record<string, () => boolean> = {
    '==': () => a.length === b.length && a.every((v, i) => v === b[i]),
    '!=': () => a.length !== b.length || a.some((v, i) => v !== b[i]),
    '<': () => a[0] < b[0],
    '>': () => a[0] > b[0],
    '<=': () => a[0] <= b[0],
    '>=': () => a[0] >= b[0],
    '&&': () => Boolean(a[0]) && Boolean(b[0]),
    '||': () => Boolean(a[0]) || Boolean(b[0]),
    '^^': () => Boolean(a[0]) !== Boolean(b[0]),
  };
  if (op in relational) {
    return relational[op]();
  }
  const kind = scalarOf(type);
  // Linear algebra products are not folded.
  if (kind === null || (op === '*' && type.kind === 'matrix')) {
    return undefined;
  }
  const count = Math.max(a.length, b.length);
  const out: Scalar[] = [];
  for (let i = 0; i < count; i++) {
    const value = scalarOperation(op, a[a.length === 1 ? 0 : i], b[b.length === 1 ? 0 : i], kind);
    if (value === undefined) {
      return undefined;
    }
    out.push(value);
  }
  return type.kind === 'scalar' ? out[0] : out;
}

export function foldUnary(op: string, value: ConstValue | undefined): ConstValue | undefined {
  if (value === undefined) {
    return undefined;
  }
  const apply = (v: Scalar): Scalar => (op === '-' ? -Number(v) : op === '!' ? !v : op === '~' ? ~Number(v) : v);
  return Array.isArray(value) ? value.map(apply) : apply(value);
}

export const fold = {
  construct(type: GType, args: readonly ExprInfo[]): ConstValue | undefined {
    const kind = scalarOf(type);
    if (kind === null || args.some((arg) => arg.value === undefined)) {
      return undefined;
    }
    const supplied = args.flatMap((arg) => flat(arg.value as ConstValue));
    const needed = componentCount(type);
    if (type.kind === 'scalar') {
      return convert(supplied[0], kind);
    }
    if (supplied.length === 1) {
      if (type.kind === 'matrix') {
        return Array.from({ length: needed }, (_, i) => (Math.floor(i / type.rows) === i % type.rows ? convert(supplied[0], kind) : 0));
      }
      return Array.from({ length: needed }, () => convert(supplied[0], kind));
    }
    // Matrix-from-matrix resizing is not folded.
    return supplied.length >= needed && !(args.length === 1 && type.kind === 'matrix') ? supplied.slice(0, needed).map((v) => convert(v, kind)) : undefined;
  },

  call(name: string, args: readonly ExprInfo[]): ConstValue | undefined {
    const values = args.map((arg) => arg.value);
    if (!values.every((v): v is number => typeof v === 'number')) {
      return undefined;
    }
    const functions: Record<string, (x: number, y: number) => number> = {
      min: Math.min,
      max: Math.max,
      pow: Math.pow,
      abs: Math.abs,
      sqrt: Math.sqrt,
      floor: Math.floor,
      ceil: Math.ceil,
      sin: Math.sin,
      cos: Math.cos,
      radians: (x) => (x * Math.PI) / 180,
    };
    return functions[name]?.(values[0], values[1]);
  },
};
