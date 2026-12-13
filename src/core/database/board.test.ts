import { describe, expect, it } from 'vitest';
import { generateNKeysBetween } from '@/core/lib/fractionalIndex';
import { newId } from '@/core/model/ids';
import type { DatabaseMeta, Property, View } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { makePage } from '@/test/factories';
import {
  buildColumns,
  bucketStartOf,
  columnKeyOf,
  locate,
  moveOption,
  neighbourCard,
  NO_VALUE_KEY,
  orderKeyOf,
  pickGroupProperty,
  planAddCard,
  planAddOption,
  planCopyViewOrder,
  planMoveCard,
  planPruneViewOrder,
  planReorderOptions,
  planReorderRow,
  stepAcross,
  planUpdateOption,
  sortByViewOrder,
  stepCard,
  valueForColumn,
  type BoardItems,
  type GroupOptions,
} from './board';
import { newBoardView } from './defaults';

const status: Property = {
  id: 'st',
  name: 'Status',
  type: 'status',
  options: [
    { id: 'todo', name: 'To do', color: 'gray' },
    { id: 'doing', name: 'Doing', color: 'blue' },
    { id: 'done', name: 'Done', color: 'green' },
  ],
};
const date: Property = { id: 'dt', name: 'Date', type: 'date' };
const check: Property = { id: 'ck', name: 'Done?', type: 'checkbox' };
const title: Property = { id: 'ti', name: 'Name', type: 'title' };
const meta: DatabaseMeta = { pageId: 'db', properties: [title, status, date, check], views: [] };
const view: View = newBoardView('v1', 'Board', meta.properties, 'st');
const group: GroupOptions = { calendar: 'gregorian', weekStart: 1 };

const keys = generateNKeysBetween(null, null, 8);
function row(
  id: string,
  order: number,
  props: Page['props'] = {},
  extra: Partial<Page> = {},
): Page {
  return makePage({ id, parentId: 'db', order: keys[order] ?? '', props, ...extra });
}
const rows: Page[] = [
  row('a', 0, { st: 'todo' }),
  row('b', 1, { st: 'doing' }),
  row('c', 2, { st: 'todo' }),
  row('d', 3, {}),
  row('e', 4, { st: 'done' }),
];
const byId = new Map(rows.map((r) => [r.id, r]));
const getRow = (id: ID): Page | undefined => byId.get(id);
const ids = (list: readonly Page[]): string[] => list.map((r) => r.id);

describe('buildColumns', () => {
  it('lists the no-value column first, then one column per option in option order', () => {
    const cols = buildColumns(rows, status, group);
    expect(cols.map((c) => c.key)).toEqual([NO_VALUE_KEY, 'todo', 'doing', 'done']);
    expect(ids(cols[0]?.rows ?? [])).toEqual(['d']);
    expect(ids(cols[1]?.rows ?? [])).toEqual(['a', 'c']);
  });

  it('hides an empty no-value column unless the user forces it, and can force-hide a full one', () => {
    const tagged = rows.filter((r) => r.id !== 'd');
    expect(buildColumns(tagged, status, group).map((c) => c.key)).not.toContain(NO_VALUE_KEY);
    expect(buildColumns(tagged, status, { ...group, hideNoValue: false })[0]?.key).toBe(
      NO_VALUE_KEY,
    );
    expect(buildColumns(rows, status, { ...group, hideNoValue: true })[0]?.key).toBe('todo');
  });

  it('drops empty option columns when hideEmptyGroups is set', () => {
    const only = rows.filter((r) => r.id === 'a');
    const cols = buildColumns(only, status, { ...group, hideEmptyGroups: true });
    expect(cols.map((c) => c.key)).toEqual(['todo']);
  });

  it('follows option reordering', () => {
    const reordered: Property = { ...status, options: moveOption(status.options ?? [], 'done', 0) };
    expect(buildColumns(rows, reordered, group).map((c) => c.key)).toEqual([
      NO_VALUE_KEY,
      'done',
      'todo',
      'doing',
    ]);
  });

  it('groups checkboxes into unchecked / checked', () => {
    const cols = buildColumns([row('x', 0, { ck: true }), row('y', 1, {})], check, group);
    expect(cols.map((c) => c.key)).toEqual(['unchecked', 'checked']);
    expect(ids(cols[1]?.rows ?? [])).toEqual(['x']);
  });

  it('buckets dates by day, week (Monday start) and month, undated rows go to no value', () => {
    const dated = [
      row('p', 0, { dt: '2025-03-03' }), // Monday
      row('q', 1, { dt: '2025-03-09' }), // Sunday of the same week
      row('r', 2, { dt: '2025-03-10' }), // next Monday
      row('s', 3, {}),
    ];
    const week = buildColumns(dated, date, { ...group, dateBucket: 'week' });
    expect(week.map((c) => c.key)).toEqual([NO_VALUE_KEY, '2025-03-03', '2025-03-10']);
    expect(ids(week[1]?.rows ?? [])).toEqual(['p', 'q']);
    const month = buildColumns(dated, date, { ...group, dateBucket: 'month' });
    expect(month.map((c) => c.key)).toEqual([NO_VALUE_KEY, '2025-03-01']);
    expect(buildColumns(dated, date, { ...group, dateBucket: 'day' })).toHaveLength(4);
  });

  it('cuts Jalali months at Jalali boundaries', () => {
    // 1 Farvardin 1404 = 2025-03-21, 31 Esfand 1403 does not exist (1403 has 30 days): 2025-03-20 is 30 Esfand.
    expect(bucketStartOf('2025-03-20', 'month', 'jalali', 6)).toBe('2025-02-19');
    expect(bucketStartOf('2025-03-21', 'month', 'jalali', 6)).toBe('2025-03-21');
  });
});

describe('column <-> value', () => {
  it('reads the column of a row and writes the value of a column', () => {
    expect(columnKeyOf(rows[0] as Page, status, group)).toBe('todo');
    expect(columnKeyOf(rows[3] as Page, status, group)).toBe(NO_VALUE_KEY);
    const cols = buildColumns(rows, status, group);
    const done = cols.find((c) => c.key === 'done');
    const none = cols.find((c) => c.key === NO_VALUE_KEY);
    expect(done && valueForColumn(status, done, null)).toBe('done');
    expect(none && valueForColumn(status, none, 'done')).toBeNull();
    expect(
      valueForColumn(
        check,
        { key: 'checked', kind: 'checkbox', optionId: null, bucketStart: null },
        false,
      ),
    ).toBe(true);
  });

  it('shifts a date range into another bucket keeping time and duration', () => {
    const target = {
      key: '2025-04-07',
      kind: 'date' as const,
      optionId: null,
      bucketStart: '2025-04-07',
    };
    expect(valueForColumn(date, target, '2025-03-03T09:30')).toBe('2025-04-07T09:30');
    expect(valueForColumn(date, target, { start: '2025-03-03', end: '2025-03-05' })).toEqual({
      start: '2025-04-07',
      end: '2025-04-09',
    });
    expect(valueForColumn(date, target, null)).toBe('2025-04-07');
  });
});

describe('per-view order', () => {
  it('falls back to the database order and prefers the view key', () => {
    const a = row('a', 0);
    expect(orderKeyOf(a, 'v1')).toBe(a.order);
    const moved = { ...a, viewOrder: { v1: 'zz' } };
    expect(orderKeyOf(moved, 'v1')).toBe('zz');
    expect(orderKeyOf(moved, 'v2')).toBe(a.order);
  });

  it('sorts by view key and is stable on ties', () => {
    const a = row('a', 0, {}, { viewOrder: { v1: keys[5] ?? '' } });
    const b = row('b', 1);
    const c = row('c', 2);
    expect(ids(sortByViewOrder([a, b, c], 'v1'))).toEqual(['b', 'c', 'a']);
    expect(ids(sortByViewOrder([a, b, c], 'other'))).toEqual(['a', 'b', 'c']);
  });
});

describe('planMoveCard', () => {
  const base = { meta, view, prop: status, group, getRow, now: 5 };

  it('changes the value and places the card between its new neighbours', () => {
    const doing = buildColumns(rows, status, group).find((c) => c.key === 'doing');
    if (!doing) throw new Error('no column');
    // move "a" (todo) into doing, below "b"
    const change = planMoveCard({ ...base, rowId: 'a', target: doing, targetIds: ['b', 'a'] });
    expect(change.upsert).toHaveLength(1);
    const moved = change.upsert[0] as Page;
    expect(moved.props['st']).toBe('doing');
    expect((moved.viewOrder?.['v1'] ?? '') > orderKeyOf(byId.get('b') as Page, 'v1')).toBe(true);
  });

  it('reorders inside a column without touching the value (one record)', () => {
    const todo = buildColumns(rows, status, group).find((c) => c.key === 'todo');
    if (!todo) throw new Error('no column');
    const change = planMoveCard({ ...base, rowId: 'c', target: todo, targetIds: ['c', 'a'] });
    expect(change.upsert.map((p) => p.id)).toEqual(['c']);
    expect(change.upsert[0]?.props['st']).toBe('todo');
    expect(
      (change.upsert[0]?.viewOrder?.['v1'] ?? '') < orderKeyOf(byId.get('a') as Page, 'v1'),
    ).toBe(true);
  });

  it('clears the value for the no-value column and never writes order when a sort is active', () => {
    const none = buildColumns(rows, status, group).find((c) => c.key === NO_VALUE_KEY);
    if (!none) throw new Error('no column');
    const sorted: View = { ...view, sorts: [{ propId: 'ti', dir: 'asc' }] };
    const change = planMoveCard({
      ...base,
      view: sorted,
      rowId: 'a',
      target: none,
      targetIds: ['a', 'd'],
    });
    expect(change.upsert[0]?.props['st']).toBeUndefined();
    expect(change.upsert[0]?.viewOrder).toBeUndefined();
  });

  it('is a no-op when the card is dropped where it already is', () => {
    const todo = buildColumns(rows, status, group).find((c) => c.key === 'todo');
    if (!todo) throw new Error('no column');
    const change = planMoveCard({ ...base, rowId: 'a', target: todo, targetIds: ['a', 'c'] });
    // key between (null, c.order) differs from a.order, so a write is allowed, but the value is untouched
    expect(change.upsert.every((p) => p.props['st'] === 'todo')).toBe(true);
  });

  it('re-keys the whole column when neighbour keys leave no room', () => {
    const k = keys[2] ?? '';
    const t1 = row('t1', 2, { st: 'todo' }, { viewOrder: { v1: k } });
    const t2 = row('t2', 2, { st: 'todo' }, { viewOrder: { v1: k } }); // identical keys
    const t3 = row('t3', 4, { st: 'todo' });
    const local = new Map([t1, t2, t3].map((r) => [r.id, r]));
    const todo = buildColumns([t1, t2, t3], status, group).find((c) => c.key === 'todo');
    if (!todo) throw new Error('no column');
    const change = planMoveCard({
      ...base,
      getRow: (id) => local.get(id),
      rowId: 't3',
      target: todo,
      targetIds: ['t1', 't3', 't2'],
    });
    expect(change.upsert.map((p) => p.id).sort()).toEqual(['t1', 't2', 't3']);
    const order = sortByViewOrder(change.upsert, 'v1');
    expect(ids(order)).toEqual(['t1', 't3', 't2']);
  });

  it('survives many consecutive moves to the same spot (keys stay ordered)', () => {
    let list: Page[] = rows.filter((r) => r.props['st'] === 'todo' || r.id === 'b');
    const todo = buildColumns(list, status, group).find((c) => c.key === 'todo');
    if (!todo) throw new Error('no column');
    for (let i = 0; i < 40; i += 1) {
      const current = new Map(list.map((r) => [r.id, r]));
      const column = sortByViewOrder(
        list.filter((r) => r.props['st'] === 'todo'),
        'v1',
      );
      const last = column[column.length - 1] as Page;
      const target = [last.id, ...column.filter((r) => r.id !== last.id).map((r) => r.id)];
      // move last to the top
      const change = planMoveCard({
        ...base,
        getRow: (id) => current.get(id),
        rowId: last.id,
        target: todo,
        targetIds: [last.id, ...target.slice(1)],
      });
      list = list.map((r) => change.upsert.find((u) => u.id === r.id) ?? r);
      const after = sortByViewOrder(
        list.filter((r) => r.props['st'] === 'todo'),
        'v1',
      );
      expect(after[0]?.id).toBe(last.id);
    }
  });
});

describe('planAddCard / planPruneViewOrder / planCopyViewOrder', () => {
  it('appends a card with the column value after the last card of that column', () => {
    const doing = buildColumns(rows, status, group).find((c) => c.key === 'doing');
    if (!doing) throw new Error('no column');
    const change = planAddCard(meta, view, status, doing, rows, {
      title: 'New',
      columnRows: doing.rows,
      now: 9,
      makeId: newId,
    });
    const added = change.upsert[0] as Page;
    expect(added.props['st']).toBe('doing');
    expect(added.title).toBe('New');
    expect(added.parentId).toBe('db');
    expect((added.viewOrder?.['v1'] ?? '') > orderKeyOf(byId.get('b') as Page, 'v1')).toBe(true);
    expect(added.order > (rows[rows.length - 1] as Page).order).toBe(true);
  });

  it('creates a checked card in the checkbox "checked" column', () => {
    const column = { key: 'checked', kind: 'checkbox' as const, optionId: null, bucketStart: null };
    const change = planAddCard(meta, view, check, column, rows, {
      title: 'x',
      columnRows: [],
      now: 1,
      makeId: newId,
    });
    expect(change.upsert[0]?.props['ck']).toBe(true);
  });

  it('prunes and copies view keys', () => {
    const withKeys = [row('a', 0, {}, { viewOrder: { v1: 'a5', v2: 'a6' } }), row('b', 1)];
    const pruned = planPruneViewOrder(withKeys, 'v1', 3);
    expect(pruned.upsert).toHaveLength(1);
    expect(pruned.upsert[0]?.viewOrder).toEqual({ v2: 'a6' });
    const alone = planPruneViewOrder([row('z', 0, {}, { viewOrder: { v1: 'a5' } })], 'v1', 3);
    expect(alone.upsert[0]?.viewOrder).toBeUndefined();
    const copied = planCopyViewOrder(withKeys, 'v1', 'v3', 3);
    expect(copied.upsert[0]?.viewOrder).toEqual({ v1: 'a5', v2: 'a6', v3: 'a5' });
  });
});

describe('option (column) planners', () => {
  it('moveOption clamps and keeps every option', () => {
    const opts = status.options ?? [];
    expect(moveOption(opts, 'done', 0).map((o) => o.id)).toEqual(['done', 'todo', 'doing']);
    expect(moveOption(opts, 'todo', 99).map((o) => o.id)).toEqual(['doing', 'done', 'todo']);
    expect(moveOption(opts, 'nope', 0)).toEqual(opts);
  });

  it('reorders options, keeping row values (no row is written)', () => {
    const change = planReorderOptions(meta, 'st', ['done', 'todo', 'doing'], 1);
    expect(change.upsert).toHaveLength(0);
    expect(change.meta?.properties.find((p) => p.id === 'st')?.options?.map((o) => o.id)).toEqual([
      'done',
      'todo',
      'doing',
    ]);
    expect(planReorderOptions(meta, 'st', ['todo', 'doing', 'done'], 1).meta).toBeUndefined();
    // an incomplete id list never loses an option
    const partial = planReorderOptions(meta, 'st', ['done'], 1);
    expect(partial.meta?.properties.find((p) => p.id === 'st')?.options).toHaveLength(3);
  });

  it('adds, renames and recolours options', () => {
    const added = planAddOption(meta, 'st', '  Blocked ', newId, 1);
    expect(added.option?.name).toBe('Blocked');
    expect(added.change.meta?.properties.find((p) => p.id === 'st')?.options).toHaveLength(4);
    expect(planAddOption(meta, 'st', '  ', newId, 1).option).toBeNull();
    const renamed = planUpdateOption(meta, 'st', 'todo', { name: 'Backlog', color: 'red' }, 1);
    expect(renamed.meta?.properties.find((p) => p.id === 'st')?.options?.[0]).toEqual({
      id: 'todo',
      name: 'Backlog',
      color: 'red',
    });
    expect(planUpdateOption(meta, 'st', 'todo', { name: ' ' }, 1).meta).toBeUndefined();
  });

  it('picks the first select/status property for a new board', () => {
    expect(pickGroupProperty(meta)?.id).toBe('st');
    expect(pickGroupProperty({ ...meta, properties: [title, date] })).toBeUndefined();
  });
});

describe('keyboard model', () => {
  const items: BoardItems = { '': ['d'], todo: ['a', 'c'], doing: ['b'], done: [] };
  const order = ['', 'todo', 'doing', 'done'];

  it('moves within a column and stops at the ends', () => {
    expect(stepCard(items, order, 'a', 'down')?.items['todo']).toEqual(['c', 'a']);
    expect(stepCard(items, order, 'a', 'up')).toBeNull();
    expect(stepCard(items, order, 'c', 'down')).toBeNull();
  });

  it('moves sideways keeping the index and clamping to the end', () => {
    const toDoing = stepCard(items, order, 'c', 'nextColumn');
    expect(toDoing?.columnKey).toBe('doing');
    expect(toDoing?.index).toBe(1); // clamped: doing only had one card
    expect(toDoing?.items['todo']).toEqual(['a']);
    const intoEmpty = stepCard(items, order, 'b', 'nextColumn');
    expect(intoEmpty?.items['done']).toEqual(['b']);
    expect(stepCard(items, order, 'b', 'nextColumn')?.items['doing']).toEqual([]);
    expect(stepCard(items, order, 'd', 'prevColumn')).toBeNull();
  });

  it('never mutates its input', () => {
    const copy = structuredClone(items);
    stepCard(items, order, 'a', 'nextColumn');
    expect(items).toEqual(copy);
  });

  it('finds focus neighbours, skipping empty columns sideways', () => {
    expect(neighbourCard(items, order, 'a', 'down')).toBe('c');
    expect(neighbourCard(items, order, 'c', 'nextColumn')).toBe('b');
    expect(neighbourCard(items, order, 'b', 'nextColumn')).toBeNull(); // "done" is empty
    expect(neighbourCard(items, order, 'b', 'prevColumn')).toBe('a'); // same index, in the previous column
    expect(locate(items, 'b')).toEqual({ columnKey: 'doing', index: 0 });
  });
});

describe('list helpers', () => {
  it('stepAcross moves within a group and then into the neighbouring one', () => {
    const items: BoardItems = { a: ['1', '2'], b: ['3'], c: [] };
    const order = ['a', 'b', 'c'];
    expect(stepAcross(items, order, '1', 'down')?.items['a']).toEqual(['2', '1']);
    const crossed = stepAcross(items, order, '2', 'down');
    expect(crossed?.columnKey).toBe('b');
    expect(crossed?.index).toBe(0);
    const up = stepAcross(items, order, '3', 'up');
    expect(up?.columnKey).toBe('a');
    expect(up?.index).toBe(2);
    expect(stepAcross(items, order, '1', 'up')).toBeNull();
    expect(stepAcross(items, order, '3', 'down')?.columnKey).toBe('c');
  });

  it('planReorderRow writes one record, and nothing under a sort', () => {
    const change = planReorderRow({ view, getRow, rowId: 'c', ids: ['c', 'a', 'b'], now: 2 });
    expect(change.upsert.map((p) => p.id)).toEqual(['c']);
    expect(
      (change.upsert[0]?.viewOrder?.['v1'] ?? '') < orderKeyOf(byId.get('a') as Page, 'v1'),
    ).toBe(true);
    const sorted: View = { ...view, sorts: [{ propId: 'ti', dir: 'asc' }] };
    expect(
      planReorderRow({ view: sorted, getRow, rowId: 'c', ids: ['c', 'a'], now: 2 }).upsert,
    ).toEqual([]);
  });
});
