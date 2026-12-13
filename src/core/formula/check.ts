import { FUNCTION_MAP, listItemType } from './functions';
import {
  T_ANY,
  T_BOOLEAN,
  T_DATE,
  T_NULL,
  T_NUMBER,
  T_STRING,
  isList,
  joinTypes,
  listOf,
  typeName,
  type FType,
  type FormulaDiagnostic,
  type Node,
} from './types';

/** Name -> id + static type of every property a formula may read. */
export type Schema = ReadonlyMap<string, { id: string; type: FType }>;

export type CheckResult =
  { ok: true; type: FType; deps: string[] } | { ok: false; error: FormulaDiagnostic };

class CheckFailure extends Error {
  constructor(readonly diagnostic: FormulaDiagnostic) {
    super(diagnostic.code);
  }
}

function fail(
  node: Pick<Node, 'start' | 'end'>,
  code: FormulaDiagnostic['code'],
  params: FormulaDiagnostic['params'] = {},
): never {
  throw new CheckFailure({ code, params, start: node.start, end: node.end });
}

const isNumeric = (t: FType): boolean => t === 'number' || t === 'any' || t === 'null';
const isBool = (t: FType): boolean => t === 'boolean' || t === 'any' || t === 'null';

type Scope = ReadonlyMap<string, FType>;

function infer(node: Node, schema: Schema, scope: Scope, deps: string[]): FType {
  const go = (n: Node, s: Scope = scope): FType => infer(n, schema, s, deps);
  switch (node.t) {
    case 'num':
      return T_NUMBER;
    case 'str':
      return T_STRING;
    case 'bool':
      return T_BOOLEAN;
    case 'null':
      return T_NULL;
    case 'var': {
      const found = scope.get(node.name);
      if (found === undefined) return fail(node, 'unknownVariable', { name: node.name });
      return found;
    }
    case 'list': {
      let item: FType = T_NULL;
      for (const child of node.items) {
        const t = go(child);
        const joined = joinTypes(item, t);
        if (!joined) return fail(child, 'branchMismatch', { a: typeName(item), b: typeName(t) });
        item = joined;
      }
      return listOf(item === 'null' ? T_ANY : item);
    }
    case 'un': {
      const t = go(node.arg);
      if (node.op === '-') {
        if (!isNumeric(t)) return fail(node.arg, 'operandType', { op: '-', a: typeName(t), expected: 'number' });
        return T_NUMBER;
      }
      if (!isBool(t)) return fail(node.arg, 'operandType', { op: 'not', a: typeName(t), expected: 'boolean' });
      return T_BOOLEAN;
    }
    case 'bin': {
      const a = go(node.l);
      const b = go(node.r);
      const bad = (expected: string): never =>
        fail(node, 'operandType', { op: node.op, a: typeName(a), b: typeName(b), expected });
      switch (node.op) {
        case 'and':
        case 'or':
          if (!isBool(a) || !isBool(b)) return bad('boolean');
          return T_BOOLEAN;
        case '==':
        case '!=':
          if (!joinTypes(a, b)) return bad(typeName(a));
          return T_BOOLEAN;
        case '<':
        case '>':
        case '<=':
        case '>=': {
          const joined = joinTypes(a, b);
          if (!joined || isList(joined) || joined === 'boolean') return bad('number, string or date');
          return T_BOOLEAN;
        }
        case '+': {
          if (isNumeric(a) && isNumeric(b)) return a === 'any' || b === 'any' ? (a === 'string' || b === 'string' ? T_STRING : T_NUMBER) : T_NUMBER;
          if ((a === 'string' || a === 'any' || a === 'null') && (b === 'string' || b === 'any' || b === 'null')) return T_STRING;
          if (a === 'date' && isNumeric(b)) return T_DATE;
          return bad('number, string or date + number');
        }
        case '-': {
          if (isNumeric(a) && isNumeric(b)) return T_NUMBER;
          if (a === 'date' && b === 'date') return T_NUMBER;
          if (a === 'date' && isNumeric(b)) return T_DATE;
          return bad('number or date');
        }
        default:
          if (!isNumeric(a) || !isNumeric(b)) return bad('number');
          return T_NUMBER;
      }
    }
    case 'call':
      return inferCall(node, schema, scope, deps, go);
  }
}

function inferCall(
  node: Extract<Node, { t: 'call' }>,
  schema: Schema,
  scope: Scope,
  deps: string[],
  go: (n: Node, s?: Scope) => FType,
): FType {
  const { name, args } = node;
  const arity = (min: number, max: number): void => {
    if (args.length < min || args.length > max) {
      fail(node, 'arity', { name, min, max: Number.isFinite(max) ? max : '∞', got: args.length });
    }
  };
  switch (name) {
    case 'prop': {
      arity(1, 1);
      const arg = args[0] as Node;
      if (arg.t !== 'str') return fail(arg, 'propNeedsLiteral');
      const found = schema.get(arg.v);
      if (!found) return fail(arg, 'unknownProperty', { name: arg.v });
      deps.push(arg.v);
      return found.type;
    }
    case 'if': {
      arity(3, 3);
      const [c, a, b] = args as [Node, Node, Node];
      const ct = go(c);
      if (!isBool(ct)) fail(c, 'argType', { fn: 'if', index: 1, expected: 'boolean', got: typeName(ct) });
      const at = go(a);
      const bt = go(b);
      const joined = joinTypes(at, bt);
      return joined ?? fail(b, 'branchMismatch', { a: typeName(at), b: typeName(bt) });
    }
    case 'ifs': {
      arity(3, Infinity);
      if (args.length % 2 === 0) return fail(node, 'arity', { name, min: 3, max: 'odd', got: args.length });
      let result: FType = T_NULL;
      for (let i = 0; i < args.length; i += 1) {
        const arg = args[i] as Node;
        const t = go(arg);
        const isCondition = i % 2 === 0 && i < args.length - 1;
        if (isCondition) {
          if (!isBool(t)) fail(arg, 'argType', { fn: 'ifs', index: i + 1, expected: 'boolean', got: typeName(t) });
        } else {
          const joined = joinTypes(result, t);
          if (!joined) return fail(arg, 'branchMismatch', { a: typeName(result), b: typeName(t) });
          result = joined;
        }
      }
      return result;
    }
    case 'map':
    case 'filter': {
      arity(2, 2);
      const [listNode, body] = args as [Node, Node];
      const lt = go(listNode);
      if (!isList(lt) && lt !== 'any' && lt !== 'null') {
        return fail(listNode, 'argType', { fn: name, index: 1, expected: 'list', got: typeName(lt) });
      }
      const inner = new Map(scope);
      inner.set('current', listItemType(lt));
      inner.set('index', T_NUMBER);
      const bt = go(body, inner);
      if (name === 'filter') {
        if (!isBool(bt)) fail(body, 'argType', { fn: 'filter', index: 2, expected: 'boolean', got: typeName(bt) });
        return isList(lt) ? lt : listOf(T_ANY);
      }
      return listOf(bt === 'null' ? T_ANY : bt);
    }
    default: {
      const fn = FUNCTION_MAP.get(name);
      if (!fn) return fail(node, 'unknownFunction', { name });
      arity(fn.min, fn.max);
      const types = args.map((a) => go(a));
      const result = fn.type(types);
      if (typeof result === 'object' && 'bad' in result) {
        const index = result.bad;
        const culprit = args[index] ?? node;
        return fail(culprit, 'argType', {
          fn: name,
          index: index + 1,
          expected: result.expected,
          got: typeName(types[index] ?? T_ANY),
        });
      }
      return result;
    }
  }
}

/** Static type inference. Never throws; the first problem is returned with a source range. */
export function checkFormula(ast: Node, schema: Schema): CheckResult {
  const deps: string[] = [];
  try {
    const type = infer(ast, schema, new Map(), deps);
    return { ok: true, type, deps: [...new Set(deps)] };
  } catch (error) {
    if (error instanceof CheckFailure) return { ok: false, error: error.diagnostic };
    throw error;
  }
}

/** Property names read through `prop("…")` literals (used for the dependency graph). */
export function collectPropNames(node: Node, out: { name: string; start: number; end: number }[] = []) {
  switch (node.t) {
    case 'call':
      if (node.name === 'prop') {
        const arg = node.args[0];
        if (arg && arg.t === 'str') out.push({ name: arg.v, start: arg.start, end: arg.end });
      }
      for (const a of node.args) collectPropNames(a, out);
      break;
    case 'list':
      for (const a of node.items) collectPropNames(a, out);
      break;
    case 'un':
      collectPropNames(node.arg, out);
      break;
    case 'bin':
      collectPropNames(node.l, out);
      collectPropNames(node.r, out);
      break;
    default:
      break;
  }
  return out;
}
