import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Property } from '../model/database';
import {
  compile,
  dependentsOf,
  evaluate,
  evaluateRow,
  parse,
  planFormulas,
  print,
  run,
  strip,
  tokenize,
  type EvalContext,
  type FType,
  type FValue,
  type Node,
  type Schema,
} from './index';

const NOW = Date.UTC(2024, 2, 20, 10, 30);
const ctx: EvalContext = { nowMs: NOW, locale: 'en' };
const schema: Schema = new Map<string, { id: string; type: FType }>([
  ['Price', { id: 'p', type: 'number' }],
  ['Qty', { id: 'q', type: 'number' }],
  ['Name', { id: 'n', type: 'string' }],
  ['Done', { id: 'd', type: 'boolean' }],
  ['Due', { id: 'due', type: 'date' }],
  ['Tags', { id: 't', type: { list: 'string' } }],
  ['Scores', { id: 's', type: { list: 'number' } }],
]);
const values = new Map<string, FValue>([
  ['Price', 12.5],
  ['Qty', 4],
  ['Name', '  Daftar  '],
  ['Done', true],
  ['Due', { ms: Date.UTC(2024, 2, 20), time: false }],
  ['Tags', ['a', 'b']],
  ['Scores', [1, 2, 3, 4]],
]);

const ok = (src: string): FValue => {
  const r = run(src, schema, values, ctx);
  if (!r.ok) throw new Error(`${src}: ${r.error.code}`);
  return r.value;
};
const errCode = (src: string): string => {
  const r = run(src, schema, values, ctx);
  return r.ok ? 'none' : r.error.code;
};

describe('formula language', () => {
  it('respects precedence and associativity', () => {
    expect(ok('1 + 2 * 3')).toBe(7);
    expect(ok('-2 ^ 2')).toBe(-4);
    expect(ok('2 ^ 3 ^ 2')).toBe(512);
    expect(ok('10 - 4 - 3')).toBe(3);
    expect(ok('not true == false')).toBe(true);
    expect(ok('1 < 2 and 2 < 3 or false')).toBe(true);
    expect(ok('7 % 4')).toBe(3);
  });

  it('reads properties and does arithmetic', () => {
    expect(ok('prop("Price") * prop("Qty")')).toBe(50);
    expect(ok('round(prop("Price") / 3, 2)')).toBe(4.17);
    expect(ok('if(prop("Done"), "yes", "no")')).toBe('yes');
    expect(ok('ifs(prop("Qty") > 10, "big", prop("Qty") > 3, "mid", "small")')).toBe('mid');
  });

  it('string functions', () => {
    expect(ok('upper(trim(prop("Name")))')).toBe('DAFTAR');
    expect(ok('concat("a", 1, true)')).toBe('a1true');
    expect(ok('replaceAll("a-b-c", "-", "+")')).toBe('a+b+c');
    expect(ok('slice("abcdef", 1, 3)')).toBe('bc');
    expect(ok('contains(prop("Tags"), "b")')).toBe(true);
    expect(ok('length("دفتر")')).toBe(4);
    expect(ok('toNumber("۱۲٫۵")')).toBe(12.5);
  });

  it('list functions', () => {
    expect(ok('sum(prop("Scores"))')).toBe(10);
    expect(ok('sum(map(prop("Scores"), current * 2))')).toBe(20);
    expect(ok('join(filter(prop("Scores"), current > 2), "|")')).toBe('3|4');
    expect(ok('max(prop("Scores"))')).toBe(4);
    expect(ok('min(3, 1, 2)')).toBe(1);
  });

  it('date functions incl. Jalali', () => {
    expect(ok('formatDate(prop("Due"), "YYYY/MM/DD", "jalali")')).toBe('1403/01/01');
    expect(ok('formatDate(prop("Due"), "YYYY/MM/DD", "fa")')).toBe('۱۴۰۳/۰۱/۰۱');
    expect(ok('formatDate(prop("Due"), "dddd, D MMMM YYYY", "en")')).toBe('Wednesday, 20 March 2024');
    expect(ok('formatDate(dateAdd(prop("Due"), 1, "months"))')).toBe('2024-04-20');
    expect(ok('formatDate(dateAdd(date1(), 1, "days"))'.replace('date1()', 'prop("Due")'))).toBe('2024-03-21');
    expect(ok('dateBetween(dateAdd(prop("Due"), 10, "days"), prop("Due"), "days")')).toBe(10);
    expect(ok('year(prop("Due"), "jalali")')).toBe(1403);
    expect(ok('weekday(prop("Due"))')).toBe(3);
    expect(ok('formatDate(today())')).toBe('2024-03-20');
    expect(ok('dateBetween(dateAdd(prop("Due"), 1, "years"), prop("Due"), "months")')).toBe(12);
  });

  it('clamps month arithmetic at month end', () => {
    expect(ok('formatDate(dateAdd(prop("Due"), 11, "months"))')).toBe('2025-02-20');
    const r = run('formatDate(dateAdd(prop("Due"), 1, "months"))', schema, new Map([['Due', { ms: Date.UTC(2024, 0, 31), time: false }]]), ctx);
    expect(r.ok && r.value).toBe('2024-02-29');
  });

  it('reports localisable errors with positions', () => {
    const e = compile('1 + ', schema);
    expect(e.ok).toBe(false);
    expect(errCode('foo(1)')).toBe('unknownFunction');
    expect(errCode('prop("Nope")')).toBe('unknownProperty');
    expect(errCode('prop(concat("a"))')).toBe('propNeedsLiteral');
    expect(errCode('1 + "a"')).toBe('operandType');
    expect(errCode('upper(1)')).toBe('argType');
    expect(errCode('if(true, 1, "a")')).toBe('branchMismatch');
    expect(errCode('round()')).toBe('arity');
    expect(errCode('1 / 0')).toBe('divZero');
    expect(errCode('"abc')).toBe('unterminatedString');
    expect(errCode('1 $ 2')).toBe('unexpectedChar');
    expect(errCode('')).toBe('empty');
    expect(errCode('x')).toBe('unknownVariable');
    const bad = compile('upper(1)', schema);
    expect(!bad.ok && bad.error.start).toBe(6);
  });

  it('survives hostile input', () => {
    expect(errCode('('.repeat(5000))).not.toBe('none');
    expect(errCode(`${'(1+'.repeat(300)}1${')'.repeat(300)}`)).toBe('tooDeep');
    expect(tokenize('a'.repeat(5000)).ok).toBe(false);
  });
});

describe('dependency graph', () => {
  const props = (formulas: Record<string, string>): Property[] => [
    { id: 'p', name: 'Price', type: 'number' },
    ...Object.entries(formulas).map(([name, expression]): Property => ({ id: `f_${name}`, name, type: 'formula', formula: { expression } })),
  ];
  const base = new Map<string, FType>([['p', 'number']]);

  it('detects cycles with a clear path and a caret', () => {
    const plan = planFormulas(props({ A: 'prop("B") + 1', B: 'prop("A") + 1' }), base);
    expect(plan.entries.get('f_A')?.error?.code).toBe('cycle');
    expect(plan.entries.get('f_A')?.error?.params['path']).toMatch(/A → B → A|B → A → B/);
    expect(plan.order).toEqual([]);
    const self = planFormulas(props({ A: 'prop("A")' }), base);
    expect(self.entries.get('f_A')?.error?.code).toBe('selfReference');
  });

  it('orders formulas topologically and infers chained types', () => {
    const plan = planFormulas(props({ C: 'prop("B") * 2', B: 'prop("Price") + 1', D: 'concat(prop("C"))' }), base);
    expect(plan.order.indexOf('f_B')).toBeLessThan(plan.order.indexOf('f_C'));
    expect(plan.entries.get('f_C')?.type).toBe('number');
    expect(plan.entries.get('f_D')?.type).toBe('string');
  });

  it('recomputes only dependents', () => {
    const plan = planFormulas(props({ B: 'prop("Price") + 1', C: 'prop("B") * 2', Z: '42' }), base);
    expect([...dependentsOf(plan, ['p'])].sort()).toEqual(['f_B', 'f_C']);
    const first = evaluateRow(plan, () => 1, ctx);
    expect(first.get('f_C')).toBe(4);
    const second = evaluateRow(plan, () => 10, ctx, { only: dependentsOf(plan, ['p']), previous: first });
    expect(second.get('f_C')).toBe(22);
    expect(second.get('f_Z')).toBe(42);
  });
});

// ------------------------------------------------------------ property-based

const span = { start: 0, end: 0 };
const num = fc.oneof(fc.nat(1000), fc.double({ min: 0, max: 1e6, noNaN: true, noDefaultInfinity: true }));
const leaf: fc.Arbitrary<Node> = fc.oneof(
  num.map((v): Node => ({ t: 'num', v, ...span })),
  fc.string({ maxLength: 8 }).map((v): Node => ({ t: 'str', v, ...span })),
  fc.boolean().map((v): Node => ({ t: 'bool', v, ...span })),
  fc.constant<Node>({ t: 'null', ...span }),
  fc.constantFrom('current', 'index', 'zzz').map((name): Node => ({ t: 'var', name, ...span })),
);
const BIN = ['+', '-', '*', '/', '%', '^', '==', '!=', '<', '>', '<=', '>=', 'and', 'or'] as const;
const FN = ['if', 'ifs', 'concat', 'length', 'round', 'min', 'max', 'sum', 'map', 'filter', 'prop', 'dateAdd', 'formatDate', 'nope', 'join', 'slice', 'toNumber', 'sqrt', 'now'];
const ast: fc.Arbitrary<Node> = fc.letrec<{ node: Node }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', maxDepth: 4 },
    leaf,
    fc.record({ items: fc.array(tie('node'), { maxLength: 3 }) }).map(({ items }): Node => ({ t: 'list', items, ...span })),
    fc.record({ op: fc.constantFrom('-', 'not' as const), arg: tie('node') }).map(({ op, arg }): Node => ({ t: 'un', op: op as '-' | 'not', arg, ...span })),
    fc.record({ op: fc.constantFrom(...BIN), l: tie('node'), r: tie('node') }).map(({ op, l, r }): Node => ({ t: 'bin', op, l, r, ...span })),
    fc.record({ name: fc.constantFrom(...FN), args: fc.array(tie('node'), { maxLength: 4 }) }).map(({ name, args }): Node => ({ t: 'call', name, args, ...span })),
  ),
})).node;

describe('formula properties (fast-check)', () => {
  it('parse(print(ast)) reproduces the tree', () => {
    fc.assert(
      fc.property(ast, (node) => {
        const reparsed = parse(print(node));
        expect(reparsed.ok).toBe(true);
        if (reparsed.ok) expect(strip(reparsed.ast)).toEqual(strip(node));
      }),
      { numRuns: 300 },
    );
  });

  it('evaluation is total: never throws, always typed', () => {
    fc.assert(
      fc.property(ast, (node) => {
        const result = evaluate(node, { ctx, prop: () => null });
        expect(typeof result.ok).toBe('boolean');
        if (!result.ok) expect(typeof result.error.code).toBe('string');
      }),
      { numRuns: 500 },
    );
  });

  it('lexer + parser + checker are total on arbitrary text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (src) => {
        const r = compile(src, schema);
        expect(typeof r.ok).toBe('boolean');
      }),
      { numRuns: 500 },
    );
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9"'()+*/%^<>=!,[\] .-]{0,60}$/), (src) => {
        expect(() => compile(src, schema)).not.toThrow();
      }),
      { numRuns: 500 },
    );
  });
});
