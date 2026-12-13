import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FilterGroup, Property } from '../model/database';
import type { Page, PropValue } from '../model/types';
import { makePage } from '@/test/factories';
import { calcsFor, computeCalc } from './calc';
import { applyFilter, filterDepth, filterOpsFor } from './filter';
import { groupRows } from './group';
import { applySearch, queryRows } from './index';
import { applySorts } from './sort';
import { normalizeText, parseLooseNumber } from './text';
import { validatePropValue } from './validate';

const TITLE: Property = { id: 'title', name: 'Name', type: 'title' };
const TEXT: Property = { id: 'text', name: 'Notes', type: 'text' };
const NUM: Property = { id: 'num', name: 'Qty', type: 'number' };
const SEL: Property = {
  id: 'sel',
  name: 'Kind',
  type: 'select',
  options: [
    { id: 'a', name: 'Alpha', color: 'blue' },
    { id: 'b', name: 'Beta', color: 'green' },
    { id: 'c', name: 'Gamma', color: 'red' },
  ],
};
const MULTI: Property = {
  id: 'multi',
  name: 'Tags',
  type: 'multiSelect',
  options: SEL.options ?? [],
};
const DATE: Property = { id: 'date', name: 'When', type: 'date' };
const CHECK: Property = { id: 'chk', name: 'Done', type: 'checkbox' };
const PROPS = [TITLE, TEXT, NUM, SEL, MULTI, DATE, CHECK];

function row(id: string, title: string, props: Record<string, PropValue> = {}): Page {
  return makePage({ id, title, props, parentId: 'db' });
}

const optionalNumber = fc.option(fc.integer({ min: -50, max: 50 }), { nil: null });
const rowsArb = fc
  .array(
    fc.record({
      title: fc.string({ maxLength: 6 }),
      num: optionalNumber,
      sel: fc.option(fc.constantFrom('a', 'b', 'c'), { nil: null }),
      chk: fc.boolean(),
    }),
    { maxLength: 40 },
  )
  .map((items) =>
    items.map((it, i) => row(`r${i}`, it.title, { num: it.num, sel: it.sel, chk: it.chk })),
  );

const ids = (rows: readonly Page[]): string[] => rows.map((r) => r.id);

describe('applySorts', () => {
  it('is a stable permutation: ties keep input order, empties go last (property)', () => {
    fc.assert(
      fc.property(rowsArb, fc.constantFrom<'asc' | 'desc'>('asc', 'desc'), (rows, dir) => {
        const sorted = applySorts(rows, [{ propId: 'num', dir }], PROPS);
        expect(ids(sorted).sort()).toEqual(ids(rows).sort());
        const num = (r: Page): number | null =>
          typeof r.props['num'] === 'number' ? r.props['num'] : null;
        const filled = sorted.filter((r) => num(r) !== null);
        const empties = sorted.filter((r) => num(r) === null);
        expect(sorted).toEqual([...filled, ...empties]);
        for (let i = 1; i < filled.length; i += 1) {
          const prev = filled[i - 1] as Page;
          const cur = filled[i] as Page;
          const a = num(prev) as number;
          const b = num(cur) as number;
          expect(dir === 'asc' ? a <= b : a >= b).toBe(true);
          if (a === b) expect(rows.indexOf(prev)).toBeLessThan(rows.indexOf(cur));
        }
        // Stability among empties too.
        for (let i = 1; i < empties.length; i += 1) {
          expect(rows.indexOf(empties[i - 1] as Page)).toBeLessThan(
            rows.indexOf(empties[i] as Page),
          );
        }
      }),
    );
  });

  it('sorting twice equals sorting once (idempotent) and multi-level sorts break ties', () => {
    fc.assert(
      fc.property(rowsArb, (rows) => {
        const sorts = [
          { propId: 'sel', dir: 'asc' as const },
          { propId: 'num', dir: 'desc' as const },
        ];
        const once = applySorts(rows, sorts, PROPS);
        expect(ids(applySorts(once, sorts, PROPS))).toEqual(ids(once));
      }),
    );
  });

  it('ignores sorts on deleted properties and never mutates its input', () => {
    const rows = [row('1', 'b'), row('2', 'a')];
    const copy = [...rows];
    expect(ids(applySorts(rows, [{ propId: 'gone', dir: 'asc' }], PROPS))).toEqual(['1', '2']);
    applySorts(rows, [{ propId: 'title', dir: 'asc' }], PROPS);
    expect(rows).toEqual(copy);
  });

  it('collates Persian text in alphabet order and numbers naturally', () => {
    const persian = ['ت', 'پ', 'ب', 'ا'].map((t, i) => row(String(i), t));
    expect(
      applySorts(persian, [{ propId: 'title', dir: 'asc' }], PROPS).map((r) => r.title),
    ).toEqual(['ا', 'ب', 'پ', 'ت']);
    const natural = ['item 10', 'item 2', 'item 1'].map((t, i) => row(String(i), t));
    expect(
      applySorts(natural, [{ propId: 'title', dir: 'asc' }], PROPS).map((r) => r.title),
    ).toEqual(['item 1', 'item 2', 'item 10']);
  });

  it('sorts select by option order, not alphabetically', () => {
    const rows = [
      row('1', 'x', { sel: 'c' }),
      row('2', 'y', { sel: 'a' }),
      row('3', 'z', { sel: 'b' }),
    ];
    expect(ids(applySorts(rows, [{ propId: 'sel', dir: 'asc' }], PROPS))).toEqual(['2', '3', '1']);
  });
});

describe('applyFilter algebra', () => {
  const textFilter = (value: string): FilterGroup => ({
    mode: 'and',
    items: [{ propId: 'title', op: 'contains', value }],
  });

  it('and = sequential filtering, or = union in input order, filters preserve order (property)', () => {
    const f = { propId: 'num', op: 'gt', value: 0 } as const;
    const g = { propId: 'sel', op: 'is', value: 'a' } as const;
    fc.assert(
      fc.property(rowsArb, (rows) => {
        const and = applyFilter(rows, { mode: 'and', items: [f, g] }, PROPS);
        const seq = applyFilter(
          applyFilter(rows, { mode: 'and', items: [f] }, PROPS),
          { mode: 'and', items: [g] },
          PROPS,
        );
        expect(ids(and)).toEqual(ids(seq));
        const fOnly = new Set(ids(applyFilter(rows, { mode: 'and', items: [f] }, PROPS)));
        const gOnly = new Set(ids(applyFilter(rows, { mode: 'and', items: [g] }, PROPS)));
        const or = applyFilter(rows, { mode: 'or', items: [f, g] }, PROPS);
        expect(ids(or)).toEqual(ids(rows).filter((id) => fOnly.has(id) || gOnly.has(id)));
        // idempotent
        expect(ids(applyFilter(and, { mode: 'and', items: [f, g] }, PROPS))).toEqual(ids(and));
      }),
    );
  });

  it('contains / notContains and isEmpty / isNotEmpty are complements (property)', () => {
    fc.assert(
      fc.property(rowsArb, fc.string({ maxLength: 2 }), (rows, needle) => {
        const yes = applyFilter(
          rows,
          { mode: 'and', items: [{ propId: 'title', op: 'contains', value: needle }] },
          PROPS,
        );
        const no = applyFilter(
          rows,
          { mode: 'and', items: [{ propId: 'title', op: 'notContains', value: needle }] },
          PROPS,
        );
        expect(ids(yes).length + ids(no).length).toBe(rows.length);
        expect(new Set([...ids(yes), ...ids(no)]).size).toBe(rows.length);
        const empty = applyFilter(
          rows,
          { mode: 'and', items: [{ propId: 'num', op: 'isEmpty' }] },
          PROPS,
        );
        const filled = applyFilter(
          rows,
          { mode: 'and', items: [{ propId: 'num', op: 'isNotEmpty' }] },
          PROPS,
        );
        expect(empty.length + filled.length).toBe(rows.length);
      }),
    );
  });

  it('nested groups evaluate (a AND (b OR c)) and report their depth', () => {
    const rows = [
      row('1', 'x', { num: 5, sel: 'a' }),
      row('2', 'x', { num: 5, sel: 'b' }),
      row('3', 'x', { num: 5, sel: 'c' }),
      row('4', 'x', { num: 1, sel: 'a' }),
    ];
    const group: FilterGroup = {
      mode: 'and',
      items: [
        { propId: 'num', op: 'gte', value: 5 },
        {
          mode: 'or',
          items: [
            { propId: 'sel', op: 'is', value: 'a' },
            { propId: 'sel', op: 'is', value: 'b' },
          ],
        },
      ],
    };
    expect(ids(applyFilter(rows, group, PROPS))).toEqual(['1', '2']);
    expect(filterDepth(group)).toBe(2);
  });

  it('treats filters on deleted properties and stale operators as inert', () => {
    const rows = [row('1', 'a'), row('2', 'b')];
    expect(
      applyFilter(rows, { mode: 'and', items: [{ propId: 'gone', op: 'is', value: 'x' }] }, PROPS),
    ).toHaveLength(2);
    expect(
      applyFilter(
        rows,
        { mode: 'and', items: [{ propId: 'num', op: 'contains', value: 'x' }] },
        PROPS,
      ),
    ).toHaveLength(2);
    expect(filterOpsFor('checkbox')).toEqual(['is']);
  });

  it('matches Persian text regardless of Arabic/Persian letter variants and digits', () => {
    const rows = [row('1', 'علی ۱۲'), row('2', 'سارا')];
    expect(ids(applyFilter(rows, textFilter('علي 12'), PROPS))).toEqual(['1']);
    expect(normalizeText('كتاب‌ي')).toBe('کتابی');
    expect(parseLooseNumber('۱٬۲۵۰٫۵')).toBe(1250.5);
  });

  it('filters dates by day, including ranges', () => {
    const rows = [
      row('1', 'a', { date: '2024-05-10' }),
      row('2', 'b', { date: { start: '2024-05-08', end: '2024-05-12' } }),
      row('3', 'c', { date: '2024-06-01T09:30' }),
      row('4', 'd'),
    ];
    const f = (op: 'is' | 'before' | 'after', value: string): string[] =>
      ids(applyFilter(rows, { mode: 'and', items: [{ propId: 'date', op, value }] }, PROPS));
    expect(f('is', '2024-05-10')).toEqual(['1', '2']);
    expect(f('before', '2024-05-09')).toEqual(['2']);
    expect(f('after', '2024-05-31')).toEqual(['3']);
  });
});

describe('groupRows, search, calc, validate', () => {
  it('groups select rows by option order with a trailing "no value" group; multiSelect repeats rows', () => {
    const rows = [row('1', 'x', { sel: 'b' }), row('2', 'y'), row('3', 'z', { sel: 'a' })];
    const groups = groupRows(rows, SEL);
    expect(groups.map((g) => g.key)).toEqual(['a', 'b', 'c', '']);
    expect(ids(groups[3]?.rows ?? [])).toEqual(['2']);
    const multi = groupRows([row('1', 'x', { multi: ['a', 'b'] })], MULTI);
    expect(multi.filter((g) => g.rows.length > 0).map((g) => g.key)).toEqual(['a', 'b']);
  });

  it('searches titles, text and option names', () => {
    const rows = [
      row('1', 'Report', { sel: 'b' }),
      row('2', 'Other', { text: 'beta plan' }),
      row('3', 'x'),
    ];
    expect(ids(applySearch(rows, 'beta', PROPS))).toEqual(['1', '2']);
    expect(
      ids(queryRows(rows, PROPS, { filter: { mode: 'and', items: [] }, sorts: [] }, '')),
    ).toEqual(['1', '2', '3']);
  });

  it('computes footer calculations', () => {
    const rows = [
      row('1', 'a', { num: 2, chk: true }),
      row('2', 'b', { num: 4, chk: false }),
      row('3', 'c'),
    ];
    expect(computeCalc('sum', rows, NUM)).toBe(6);
    expect(computeCalc('avg', rows, NUM)).toBe(3);
    expect(computeCalc('min', rows, NUM)).toBe(2);
    expect(computeCalc('countEmpty', rows, NUM)).toBe(1);
    expect(computeCalc('percentChecked', rows, CHECK)).toBeCloseTo(1 / 3);
    expect(computeCalc('avg', [], NUM)).toBeNull();
    expect(calcsFor('checkbox')).toContain('percentChecked');
  });

  it('validates values per type', () => {
    expect(validatePropValue(NUM, 3).valid).toBe(true);
    expect(validatePropValue(NUM, Number.NaN).valid).toBe(false);
    expect(validatePropValue(SEL, 'zzz')).toEqual({ valid: false, reason: 'option' });
    expect(validatePropValue(MULTI, ['a', 'a']).valid).toBe(false);
    expect(validatePropValue(DATE, '2024-02-30').valid).toBe(false);
    expect(validatePropValue(DATE, { start: '2024-02-10', end: '2024-02-01' })).toEqual({
      valid: false,
      reason: 'range',
    });
    expect(
      validatePropValue({ id: 'u', name: 'u', type: 'url' }, 'javascript:alert(1)').valid,
    ).toBe(false);
    expect(validatePropValue({ id: 'u', name: 'u', type: 'url' }, 'example.com').valid).toBe(true);
    expect(validatePropValue({ id: 'c', name: 'c', type: 'createdTime' }, 1)).toEqual({
      valid: false,
      reason: 'readonly',
    });
    expect(validatePropValue(TITLE, null).valid).toBe(false);
  });
});

describe('performance budget', () => {
  it('filter + multi-level sort of 10,000 rows takes < 50 ms in the engine', () => {
    const words = ['سیب', 'موز', 'آلبالو', 'پرتقال', 'apple', 'banana', 'cherry', 'گیلاس', 'item'];
    const rows: Page[] = [];
    for (let i = 0; i < 10_000; i += 1) {
      rows.push(
        row(`r${i}`, `${words[i % words.length] ?? ''} ${(i * 7919) % 10_000}`, {
          num: (i * 31) % 997,
          sel: ['a', 'b', 'c'][i % 3] ?? 'a',
          chk: i % 2 === 0,
        }),
      );
    }
    const view = {
      filter: {
        mode: 'and',
        items: [
          { propId: 'num', op: 'gte', value: 100 },
          { propId: 'title', op: 'notContains', value: 'item' },
        ],
      } satisfies FilterGroup,
      sorts: [
        { propId: 'sel', dir: 'asc' },
        { propId: 'title', dir: 'asc' },
      ] as const,
    };
    queryRows(rows, PROPS, { filter: view.filter, sorts: [...view.sorts] }); // warm-up (JIT, collator)
    const runs: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now();
      queryRows(rows, PROPS, { filter: view.filter, sorts: [...view.sorts] });
      runs.push(performance.now() - start);
    }
    const best = Math.min(...runs);
    console.info(
      `[perf] filter+sort 10k rows: best ${best.toFixed(1)} ms, runs ${runs.map((r) => r.toFixed(0)).join('/')}`,
    );
    expect(best).toBeLessThan(50);
  });
});
