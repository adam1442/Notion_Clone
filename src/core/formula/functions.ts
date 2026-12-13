import { parseLooseNumber } from '../query/text';
import {
  DATE_LOCALES,
  DATE_UNITS,
  addToDate,
  dateToIso,
  defaultPattern,
  diffDates,
  fieldsOf,
  formatFormulaDate,
  isoWeekday,
  wallClock,
  type DateLocale,
  type DateUnit,
} from './dates';
import {
  T_ANY,
  T_BOOLEAN,
  T_DATE,
  T_NUMBER,
  T_STRING,
  isFDate,
  isList,
  joinTypes,
  listOf,
  typeName,
  type ErrorParams,
  type FDate,
  type FType,
  type FValue,
  type FormulaErrorCode,
} from './types';

/** Thrown inside the evaluator only; `evaluate()` converts it to a typed result. */
export class FormulaRuntimeError extends Error {
  constructor(
    readonly code: FormulaErrorCode,
    readonly params: ErrorParams = {},
  ) {
    super(code);
  }
}

export interface EvalContext {
  /** Wall-clock "now" (see FDate); injectable so evaluation is deterministic in tests. */
  nowMs: number;
  /** Default locale of formatDate when the formula does not pass one. */
  locale: DateLocale;
}

export type FnCategory = 'logic' | 'text' | 'math' | 'date' | 'list' | 'convert';

export interface FnDef {
  name: string;
  category: FnCategory;
  /** Shown in the reference panel and autocomplete. */
  signature: string;
  min: number;
  max: number;
  /** Static result type, or the index + description of the first bad argument. */
  type: (args: readonly FType[]) => FType | { bad: number; expected: string };
  call: (args: readonly FValue[], ctx: EvalContext) => FValue;
}

/** Lazy / scope-introducing forms are implemented by the checker and evaluator themselves. */
export const SPECIAL_FORMS: readonly { name: string; category: FnCategory; signature: string; min: number; max: number }[] = [
  { name: 'prop', category: 'logic', signature: 'prop("Name")', min: 1, max: 1 },
  { name: 'if', category: 'logic', signature: 'if(condition, then, else)', min: 3, max: 3 },
  { name: 'ifs', category: 'logic', signature: 'ifs(cond1, value1, cond2, value2, …, else)', min: 3, max: Infinity },
  { name: 'map', category: 'list', signature: 'map(list, expression)', min: 2, max: 2 },
  { name: 'filter', category: 'list', signature: 'filter(list, condition)', min: 2, max: 2 },
];

// ------------------------------------------------------------------ type helpers

const okNum = (t: FType): boolean => t === 'number' || t === 'any' || t === 'null';
const okStr = (t: FType): boolean => t === 'string' || t === 'any' || t === 'null';
const okBool = (t: FType): boolean => t === 'boolean' || t === 'any' || t === 'null';
const okDate = (t: FType): boolean => t === 'date' || t === 'any' || t === 'null';
const okList = (t: FType): boolean => isList(t) || t === 'any' || t === 'null';

interface Spec {
  label: string;
  ok: (t: FType) => boolean;
  optional?: boolean;
}
const NUM: Spec = { label: 'number', ok: okNum };
const STR: Spec = { label: 'string', ok: okStr };
const DATE: Spec = { label: 'date', ok: okDate };
const LIST: Spec = { label: 'list', ok: okList };
const ANYV: Spec = { label: 'any', ok: () => true };
const opt = (s: Spec): Spec => ({ ...s, optional: true });

function typed(
  specs: readonly Spec[],
  ret: FType | ((args: readonly FType[]) => FType),
): FnDef['type'] {
  return (args) => {
    for (let i = 0; i < args.length; i += 1) {
      const spec = specs[i] ?? specs[specs.length - 1];
      const arg = args[i];
      if (spec && arg !== undefined && !spec.ok(arg)) return { bad: i, expected: spec.label };
    }
    return typeof ret === 'function' ? ret(args) : ret;
  };
}

// ------------------------------------------------------------------ value helpers

export function toText(v: FValue): string {
  if (v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (isFDate(v)) return dateToIso(v);
  return (v as readonly FValue[]).map(toText).join(', ');
}

const bad = (arg: string): never => {
  throw new FormulaRuntimeError('badArgument', { arg });
};
const num = (v: FValue | undefined): number => {
  if (v === null || v === undefined) return 0;
  return typeof v === 'number' ? v : bad('number');
};
const str = (v: FValue | undefined): string => {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v : bad('string');
};
const date = (v: FValue | undefined): FDate | null => {
  if (v === null || v === undefined) return null;
  return isFDate(v) ? v : bad('date');
};
const list = (v: FValue | undefined): readonly FValue[] => {
  if (v === null || v === undefined) return [];
  return Array.isArray(v) ? (v as readonly FValue[]) : bad('list');
};
const finite = (n: number): number => {
  if (!Number.isFinite(n)) throw new FormulaRuntimeError('badArgument', { arg: 'number' });
  return n;
};

export function valuesEqual(a: FValue, b: FValue): boolean {
  if (isFDate(a) && isFDate(b)) return a.ms === b.ms;
  if (Array.isArray(a) && Array.isArray(b)) {
    const x = a as readonly FValue[];
    const y = b as readonly FValue[];
    return x.length === y.length && x.every((item, i) => valuesEqual(item, y[i] ?? null));
  }
  return a === b;
}

function unitOf(v: FValue | undefined): DateUnit {
  const s = str(v).toLowerCase();
  const unit = DATE_UNITS.find((u) => u === s || u.slice(0, -1) === s);
  if (!unit) throw new FormulaRuntimeError('badUnit', { unit: s });
  return unit;
}

function localeOf(v: FValue | undefined, fallback: DateLocale): DateLocale {
  if (v === undefined || v === null) return fallback;
  const s = str(v);
  const found = DATE_LOCALES.find((l) => l === s);
  if (!found) throw new FormulaRuntimeError('badArgument', { arg: 'locale' });
  return found;
}

function extremum(args: readonly FValue[], pick: (a: number, b: number) => number): FValue {
  const flat = args.length === 1 && Array.isArray(args[0]) ? list(args[0]) : args;
  const numbers = flat.filter((v): v is number => typeof v === 'number');
  if (numbers.length === 0) return null;
  return numbers.reduce((a, b) => pick(a, b));
}

// ------------------------------------------------------------------ function table

const f = (def: FnDef): FnDef => def;

const sameAsFirst = (args: readonly FType[]): FType => args[0] ?? T_ANY;

export const FUNCTIONS: readonly FnDef[] = [
  // ---- text
  f({
    name: 'concat',
    category: 'text',
    signature: 'concat(a, b, …)',
    min: 1,
    max: Infinity,
    type: typed([ANYV], T_STRING),
    call: (a) => a.map(toText).join(''),
  }),
  f({
    name: 'length',
    category: 'text',
    signature: 'length(text | list)',
    min: 1,
    max: 1,
    type: typed([{ label: 'string or list', ok: (t) => okStr(t) || isList(t) }], T_NUMBER),
    call: ([v]) => (Array.isArray(v) ? (v as readonly FValue[]).length : Array.from(str(v ?? null)).length),
  }),
  f({
    name: 'contains',
    category: 'text',
    signature: 'contains(text | list, value)',
    min: 2,
    max: 2,
    type: typed([{ label: 'string or list', ok: (t) => okStr(t) || isList(t) }, ANYV], T_BOOLEAN),
    call: ([hay, needle]) =>
      Array.isArray(hay)
        ? (hay as readonly FValue[]).some((x) => valuesEqual(x, needle ?? null))
        : str(hay ?? null).includes(toText(needle ?? null)),
  }),
  f({
    name: 'replace',
    category: 'text',
    signature: 'replace(text, find, with)',
    min: 3,
    max: 3,
    type: typed([STR], T_STRING),
    call: ([s, a, b]) => str(s).replace(str(a), () => str(b)),
  }),
  f({
    name: 'replaceAll',
    category: 'text',
    signature: 'replaceAll(text, find, with)',
    min: 3,
    max: 3,
    type: typed([STR], T_STRING),
    call: ([s, a, b]) => {
      const find = str(a);
      return find === '' ? str(s) : str(s).split(find).join(str(b));
    },
  }),
  f({ name: 'lower', category: 'text', signature: 'lower(text)', min: 1, max: 1, type: typed([STR], T_STRING), call: ([s]) => str(s).toLowerCase() }),
  f({ name: 'upper', category: 'text', signature: 'upper(text)', min: 1, max: 1, type: typed([STR], T_STRING), call: ([s]) => str(s).toUpperCase() }),
  f({ name: 'trim', category: 'text', signature: 'trim(text)', min: 1, max: 1, type: typed([STR], T_STRING), call: ([s]) => str(s).trim() }),
  f({
    name: 'slice',
    category: 'text',
    signature: 'slice(text | list, start, end?)',
    min: 2,
    max: 3,
    type: typed(
      [{ label: 'string or list', ok: (t) => okStr(t) || isList(t) }, NUM, opt(NUM)],
      (args) => (isList(args[0] ?? T_ANY) ? (args[0] as FType) : T_STRING),
    ),
    call: ([v, a, b]) => {
      const from = Math.trunc(num(a));
      const to = b === undefined ? undefined : Math.trunc(num(b));
      return Array.isArray(v) ? (v as readonly FValue[]).slice(from, to) : Array.from(str(v ?? null)).slice(from, to).join('');
    },
  }),
  f({
    name: 'format',
    category: 'text',
    signature: 'format(value)',
    min: 1,
    max: 1,
    type: typed([ANYV], T_STRING),
    call: ([v]) => toText(v ?? null),
  }),
  // ---- math
  f({
    name: 'round',
    category: 'math',
    signature: 'round(number, digits?)',
    min: 1,
    max: 2,
    type: typed([NUM, opt(NUM)], T_NUMBER),
    call: ([n, d]) => {
      const k = 10 ** Math.min(15, Math.max(0, Math.trunc(num(d))));
      return finite(Math.round((num(n) + Number.EPSILON) * k) / k);
    },
  }),
  f({ name: 'floor', category: 'math', signature: 'floor(number)', min: 1, max: 1, type: typed([NUM], T_NUMBER), call: ([n]) => Math.floor(num(n)) }),
  f({ name: 'ceil', category: 'math', signature: 'ceil(number)', min: 1, max: 1, type: typed([NUM], T_NUMBER), call: ([n]) => Math.ceil(num(n)) }),
  f({ name: 'abs', category: 'math', signature: 'abs(number)', min: 1, max: 1, type: typed([NUM], T_NUMBER), call: ([n]) => Math.abs(num(n)) }),
  f({
    name: 'min',
    category: 'math',
    signature: 'min(a, b, …) | min(list)',
    min: 1,
    max: Infinity,
    type: typed([{ label: 'number or list', ok: (t) => okNum(t) || isList(t) }], T_NUMBER),
    call: (a) => extremum(a, Math.min),
  }),
  f({
    name: 'max',
    category: 'math',
    signature: 'max(a, b, …) | max(list)',
    min: 1,
    max: Infinity,
    type: typed([{ label: 'number or list', ok: (t) => okNum(t) || isList(t) }], T_NUMBER),
    call: (a) => extremum(a, Math.max),
  }),
  f({
    name: 'sqrt',
    category: 'math',
    signature: 'sqrt(number)',
    min: 1,
    max: 1,
    type: typed([NUM], T_NUMBER),
    call: ([n]) => {
      const x = num(n);
      if (x < 0) throw new FormulaRuntimeError('badArgument', { arg: 'number' });
      return Math.sqrt(x);
    },
  }),
  f({
    name: 'pow',
    category: 'math',
    signature: 'pow(base, exponent)',
    min: 2,
    max: 2,
    type: typed([NUM], T_NUMBER),
    call: ([a, b]) => finite(num(a) ** num(b)),
  }),
  // ---- date
  f({ name: 'now', category: 'date', signature: 'now()', min: 0, max: 0, type: typed([], T_DATE), call: (_a, ctx) => wallClock(new Date(ctx.nowMs), true) }),
  f({ name: 'today', category: 'date', signature: 'today()', min: 0, max: 0, type: typed([], T_DATE), call: (_a, ctx) => ({ ms: Math.floor(ctx.nowMs / 86_400_000) * 86_400_000, time: false }) }),
  f({
    name: 'dateAdd',
    category: 'date',
    signature: 'dateAdd(date, amount, unit)',
    min: 3,
    max: 3,
    type: typed([DATE, NUM, STR], T_DATE),
    call: ([d, n, u]) => {
      const base = date(d);
      return base ? addToDate(base, num(n), unitOf(u)) : null;
    },
  }),
  f({
    name: 'dateSubtract',
    category: 'date',
    signature: 'dateSubtract(date, amount, unit)',
    min: 3,
    max: 3,
    type: typed([DATE, NUM, STR], T_DATE),
    call: ([d, n, u]) => {
      const base = date(d);
      return base ? addToDate(base, -num(n), unitOf(u)) : null;
    },
  }),
  f({
    name: 'dateBetween',
    category: 'date',
    signature: 'dateBetween(a, b, unit)',
    min: 3,
    max: 3,
    type: typed([DATE, DATE, STR], T_NUMBER),
    call: ([a, b, u]) => {
      const x = date(a);
      const y = date(b);
      return x && y ? diffDates(x, y, unitOf(u)) : null;
    },
  }),
  f({
    name: 'formatDate',
    category: 'date',
    signature: 'formatDate(date, pattern?, locale?)',
    min: 1,
    max: 3,
    type: typed([DATE, opt(STR), opt(STR)], T_STRING),
    call: ([d, p, l], ctx) => {
      const x = date(d);
      if (!x) return '';
      return formatFormulaDate(x, p === undefined || p === null ? defaultPattern(x) : str(p), localeOf(l, ctx.locale));
    },
  }),
  ...(['year', 'month', 'day'] as const).map((name) =>
    f({
      name,
      category: 'date',
      signature: `${name}(date, locale?)`,
      min: 1,
      max: 2,
      type: typed([DATE, opt(STR)], T_NUMBER),
      call: ([d, l]) => {
        const x = date(d);
        return x ? fieldsOf(x, localeOf(l, 'gregorian'))[name] : null;
      },
    }),
  ),
  f({
    name: 'weekday',
    category: 'date',
    signature: 'weekday(date)',
    min: 1,
    max: 1,
    type: typed([DATE], T_NUMBER),
    call: ([d]) => {
      const x = date(d);
      return x ? isoWeekday(x) : null;
    },
  }),
  // ---- list
  f({
    name: 'sum',
    category: 'list',
    signature: 'sum(list)',
    min: 1,
    max: 1,
    type: typed([{ label: 'list<number>', ok: (t) => (isList(t) ? okNum(t.list) : okList(t)) }], T_NUMBER),
    call: ([l]) => list(l).reduce<number>((acc, v) => acc + (typeof v === 'number' ? v : 0), 0),
  }),
  f({
    name: 'join',
    category: 'list',
    signature: 'join(list, separator?)',
    min: 1,
    max: 2,
    type: typed([LIST, opt(STR)], T_STRING),
    call: ([l, s]) =>
      list(l)
        .map(toText)
        .join(s === undefined ? ', ' : str(s)),
  }),
  // ---- convert / misc
  f({
    name: 'toNumber',
    category: 'convert',
    signature: 'toNumber(value)',
    min: 1,
    max: 1,
    type: typed([ANYV], T_NUMBER),
    call: ([v]) => {
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (typeof v === 'string') return parseLooseNumber(v);
      return null;
    },
  }),
  f({ name: 'toText', category: 'convert', signature: 'toText(value)', min: 1, max: 1, type: typed([ANYV], T_STRING), call: ([v]) => toText(v ?? null) }),
  f({
    name: 'empty',
    category: 'logic',
    signature: 'empty(value)',
    min: 1,
    max: 1,
    type: typed([ANYV], T_BOOLEAN),
    call: ([v]) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0),
  }),
  f({ name: 'not', category: 'logic', signature: 'not(condition)', min: 1, max: 1, type: typed([{ label: 'boolean', ok: okBool }], T_BOOLEAN), call: ([v]) => v !== true }),
];

export const FUNCTION_MAP: ReadonlyMap<string, FnDef> = new Map(FUNCTIONS.map((fn) => [fn.name, fn]));

export const ALL_FUNCTION_NAMES: readonly string[] = [
  ...SPECIAL_FORMS.map((s) => s.name),
  ...FUNCTIONS.map((fn) => fn.name),
].sort((a, b) => a.localeCompare(b));

export interface FunctionDoc {
  name: string;
  category: FnCategory;
  signature: string;
}

export const FUNCTION_DOCS: readonly FunctionDoc[] = [...SPECIAL_FORMS, ...FUNCTIONS]
  .map(({ name, category, signature }) => ({ name, category, signature }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Result type for the special forms that depend on their arguments. */
export function listItemType(t: FType): FType {
  return isList(t) ? t.list : T_ANY;
}

export { joinTypes, listOf, sameAsFirst, typeName };
