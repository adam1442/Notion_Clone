import { FUNCTION_MAP, FormulaRuntimeError, toText, valuesEqual, type EvalContext } from './functions';
import { addToDate } from './dates';
import {
  isFDate,
  type FDate,
  type FValue,
  type FormulaDiagnostic,
  type Node,
} from './types';

export interface EvalEnv {
  ctx: EvalContext;
  /** Value of `prop("name")`. Must not throw. */
  prop: (name: string) => FValue;
}

export type EvalResult = { ok: true; value: FValue } | { ok: false; error: FormulaDiagnostic };

/** Upper bound of node visits per evaluation: nested map/filter over big lists cannot hang the UI. */
const STEP_BUDGET = 200_000;

interface State {
  env: EvalEnv;
  steps: number;
  vars: ReadonlyMap<string, FValue>;
}

const truthy = (v: FValue): boolean => v === true;

function asNumber(v: FValue): number {
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  throw new FormulaRuntimeError('badArgument', { arg: 'number' });
}

function compare(a: FValue, b: FValue): number | null {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (isFDate(a) && isFDate(b)) return a.ms - b.ms;
  return null; // empty or mixed: no ordering, every comparison is false
}

function evalNode(node: Node, st: State): FValue {
  st.steps += 1;
  if (st.steps > STEP_BUDGET) throw new FormulaRuntimeError('tooLong', { max: STEP_BUDGET });
  switch (node.t) {
    case 'num':
    case 'str':
    case 'bool':
      return node.v;
    case 'null':
      return null;
    case 'var':
      return st.vars.get(node.name) ?? null;
    case 'list':
      return node.items.map((item) => evalNode(item, st));
    case 'un': {
      const v = evalNode(node.arg, st);
      return node.op === '-' ? -asNumber(v) : !truthy(v);
    }
    case 'bin': {
      if (node.op === 'and') return truthy(evalNode(node.l, st)) && truthy(evalNode(node.r, st));
      if (node.op === 'or') return truthy(evalNode(node.l, st)) || truthy(evalNode(node.r, st));
      const a = evalNode(node.l, st);
      const b = evalNode(node.r, st);
      switch (node.op) {
        case '==':
          return valuesEqual(a, b);
        case '!=':
          return !valuesEqual(a, b);
        case '<':
        case '>':
        case '<=':
        case '>=': {
          const c = compare(a, b);
          if (c === null) return false;
          return node.op === '<' ? c < 0 : node.op === '>' ? c > 0 : node.op === '<=' ? c <= 0 : c >= 0;
        }
        case '+': {
          if (isFDate(a)) return addToDate(a, asNumber(b), 'days');
          if (typeof a === 'string' || typeof b === 'string') return toText(a) + toText(b);
          return asNumber(a) + asNumber(b);
        }
        case '-': {
          if (isFDate(a) && isFDate(b)) return Math.trunc((a.ms - b.ms) / 86_400_000);
          if (isFDate(a)) return addToDate(a as FDate, -asNumber(b), 'days');
          return asNumber(a) - asNumber(b);
        }
        case '*':
          return asNumber(a) * asNumber(b);
        case '/':
        case '%': {
          const d = asNumber(b);
          if (d === 0) throw new FormulaRuntimeError('divZero');
          return node.op === '/' ? asNumber(a) / d : asNumber(a) % d;
        }
        default: {
          const p = asNumber(a) ** asNumber(b);
          if (!Number.isFinite(p)) throw new FormulaRuntimeError('badArgument', { arg: 'number' });
          return p;
        }
      }
    }
    case 'call':
      return evalCall(node, st);
  }
}

function evalCall(node: Extract<Node, { t: 'call' }>, st: State): FValue {
  const { name, args } = node;
  switch (name) {
    case 'prop': {
      const arg = args[0];
      return arg && arg.t === 'str' ? st.env.prop(arg.v) : null;
    }
    case 'if':
      return truthy(evalNode(args[0] as Node, st)) ? evalNode(args[1] as Node, st) : evalNode(args[2] as Node, st);
    case 'ifs': {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (truthy(evalNode(args[i] as Node, st))) return evalNode(args[i + 1] as Node, st);
      }
      return evalNode(args[args.length - 1] as Node, st);
    }
    case 'map':
    case 'filter': {
      const source = evalNode(args[0] as Node, st);
      const items: readonly FValue[] = Array.isArray(source) ? (source as readonly FValue[]) : [];
      const body = args[1] as Node;
      const out: FValue[] = [];
      items.forEach((item, index) => {
        const vars = new Map(st.vars);
        vars.set('current', item);
        vars.set('index', index);
        const result = evalNode(body, { ...st, vars, steps: st.steps });
        st.steps += 1;
        if (name === 'map') out.push(result);
        else if (truthy(result)) out.push(item);
      });
      return out;
    }
    default: {
      const fn = FUNCTION_MAP.get(name);
      if (!fn) throw new FormulaRuntimeError('unknownFunction', { name });
      return fn.call(
        args.map((a) => evalNode(a, st)),
        st.env.ctx,
      );
    }
  }
}

/**
 * Total evaluator: any failure (division by zero, bad argument, budget) is returned as a typed
 * error value, never thrown. Unknown exceptions are also converted, so a corrupt AST cannot break
 * rendering (property-tested).
 */
export function evaluate(ast: Node, env: EvalEnv): EvalResult {
  try {
    return { ok: true, value: evalNode(ast, { env, steps: 0, vars: new Map() }) };
  } catch (error) {
    if (error instanceof FormulaRuntimeError) {
      return { ok: false, error: { code: error.code, params: error.params, start: ast.start, end: ast.end } };
    }
    return { ok: false, error: { code: 'badArgument', params: { arg: 'value' }, start: ast.start, end: ast.end } };
  }
}
