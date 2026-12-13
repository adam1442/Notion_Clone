import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createDefaultMeta, viewColumns, type DefaultNames } from './defaults';
import { planCoercion } from './coerce';
import {
  invertChange,
  mergeChanges,
  planAddProperty,
  planAddRows,
  planArchiveRows,
  planConvertProperty,
  planDeleteProperty,
  planDeleteView,
  planDuplicateRows,
  planMoveProperty,
  planMoveRow,
  planSetCells,
  planSetOptions,
  planUpdateView,
  type Change,
} from './ops';
import { copyRect, planPaste } from './paste';
import { cellToText, parseTsv, serializeTsv, textToCell } from './tsv';
import { buildTreeIndex } from '../lib/tree';
import { createHistory } from '../history/history';
import type { DatabaseMeta, Property } from '../model/database';
import type { Page } from '../model/types';
import { makePage } from '@/test/factories';

const NAMES: DefaultNames = {
  title: 'Name',
  tags: 'Tags',
  date: 'Date',
  status: 'Status',
  notStarted: 'Not started',
  inProgress: 'In progress',
  done: 'Done',
  view: 'Table',
};
let counter = 0;
const makeId = (): string => `id${(counter += 1)}`;
const META: DatabaseMeta = createDefaultMeta('db', NAMES, makeId);
const prop = (type: Property['type']): Property => {
  const found = META.properties.find((p) => p.type === type);
  if (!found) throw new Error(`no ${type}`);
  return found;
};
const TITLE = prop('title');
const TAGS = prop('multiSelect');
const STATUS = prop('status');
const DATE = prop('date');

function rows(n: number): Page[] {
  const created = planAddRows(
    META,
    [],
    Array.from({ length: n }, (_, i) => ({ title: `Row ${i}` })),
    {
      now: 1,
      makeId,
    },
  );
  return created.upsert;
}

function apply(pages: Page[], change: Change): Page[] {
  const map = new Map(pages.map((p) => [p.id, p]));
  for (const p of change.upsert) map.set(p.id, p);
  for (const id of change.remove) map.delete(id);
  return [...map.values()].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
}

describe('default database', () => {
  it('starts with Title + Tags + Date + Status and one Table view', () => {
    expect(META.properties.map((p) => p.type)).toEqual(['title', 'multiSelect', 'date', 'status']);
    expect(META.views).toHaveLength(1);
    expect(META.views[0]).toMatchObject({ name: 'Table', type: 'table' });
    expect(STATUS.options?.map((o) => o.name)).toEqual(['Not started', 'In progress', 'Done']);
    expect(viewColumns(META, META.views[0] as never).map((p) => p.id)).toEqual(
      META.properties.map((p) => p.id),
    );
  });
});

describe('row operations', () => {
  it('appends, prepends and inserts after a row with ordered keys', () => {
    const base = rows(3);
    const after = planAddRows(META, base, [{ title: 'X' }], {
      afterId: base[0]?.id ?? '',
      now: 2,
      makeId,
    });
    const first = planAddRows(META, base, [{ title: 'F' }], { afterId: null, now: 2, makeId });
    expect(apply(base, after).map((r) => r.title)).toEqual(['Row 0', 'X', 'Row 1', 'Row 2']);
    expect(apply(base, first).map((r) => r.title)).toEqual(['F', 'Row 0', 'Row 1', 'Row 2']);
  });

  it('moves rows and duplicates directly after the source', () => {
    const base = rows(4);
    const moved = apply(base, planMoveRow(base, base[3]?.id ?? '', base[0]?.id ?? '', 2));
    expect(moved.map((r) => r.title)).toEqual(['Row 3', 'Row 0', 'Row 1', 'Row 2']);
    const dup = apply(
      base,
      planDuplicateRows(base, [base[1]?.id ?? ''], { now: 3, makeId, suffix: '(copy)' }),
    );
    expect(dup.map((r) => r.title)).toEqual(['Row 0', 'Row 1', 'Row 1 (copy)', 'Row 2', 'Row 3']);
  });

  it('sets cells, writes titles to the page, skips invalid and read-only edits', () => {
    const base = rows(1);
    const row = base[0] as Page;
    const status = STATUS.options?.[1]?.id ?? '';
    const change = planSetCells(
      META,
      (id) => (id === row.id ? row : undefined),
      [
        { rowId: row.id, propId: TITLE.id, value: 'Hello' },
        { rowId: row.id, propId: STATUS.id, value: status },
        { rowId: row.id, propId: STATUS.id, value: 'not-an-option' },
        { rowId: row.id, propId: DATE.id, value: '2024-13-40' },
      ],
      9,
    );
    expect(change.skipped).toBe(2);
    const updated = change.upsert[0] as Page;
    expect(updated.title).toBe('Hello');
    expect(updated.props[STATUS.id]).toBe(status);
    expect(updated.updatedAt).toBe(9);
  });

  it('archives a row with its sub-pages', () => {
    const base = rows(1);
    const child = makePage({ id: 'child', parentId: base[0]?.id ?? null });
    const index = buildTreeIndex([...base, child], 'all');
    const change = planArchiveRows(index, [base[0]?.id ?? ''], 5);
    expect(change.upsert.map((p) => p.archivedAt)).toEqual([5, 5]);
  });

  it('invertChange restores previous versions and removes created rows (undo contract)', () => {
    const base = rows(2);
    const added = planAddRows(META, base, [{ title: 'New' }], { now: 2, makeId });
    const edited = planSetCells(
      META,
      (id) => base.find((r) => r.id === id),
      [{ rowId: base[0]?.id ?? '', propId: TITLE.id, value: 'Z' }],
      3,
    );
    const change = mergeChanges(added, edited);
    const state = new Map(base.map((p) => [p.id, p]));
    const inverse = invertChange(
      change,
      (id) => state.get(id),
      () => META,
    );
    const after = apply(apply(base, change), inverse);
    expect(after.map((r) => r.title)).toEqual(['Row 0', 'Row 1']);
  });
});

describe('schema operations', () => {
  it('delete property strips values and cleans filters, sorts and visibility', () => {
    const base = rows(2).map((r) => ({
      ...r,
      props: { [STATUS.id]: STATUS.options?.[0]?.id ?? '' },
    }));
    let meta = planUpdateView(META, META.views[0]?.id ?? '', {
      sorts: [{ propId: STATUS.id, dir: 'asc' }],
      filter: { mode: 'and', items: [{ propId: STATUS.id, op: 'isNotEmpty' }] },
      calcs: { [STATUS.id]: 'count' },
    }).meta as DatabaseMeta;
    const change = planDeleteProperty(meta, base, STATUS.id, 4);
    meta = change.meta as DatabaseMeta;
    expect(meta.properties.find((p) => p.id === STATUS.id)).toBeUndefined();
    const view = meta.views[0];
    expect(view?.sorts).toEqual([]);
    expect(view?.filter.items).toEqual([]);
    expect(view?.visibleProps).not.toContain(STATUS.id);
    expect(change.upsert.every((r) => r.props[STATUS.id] === undefined)).toBe(true);
    expect(planDeleteProperty(META, base, TITLE.id, 4).meta).toBeUndefined(); // title is permanent
  });

  it('removing an option clears it from rows (select and multiSelect)', () => {
    const [a, b] = TAGS.options ?? [];
    const withTags = planSetOptions(
      META,
      [],
      TAGS.id,
      [
        { id: 'o1', name: 'one', color: 'blue' },
        { id: 'o2', name: 'two', color: 'red' },
      ],
      1,
    ).meta as DatabaseMeta;
    void a;
    void b;
    const base = rows(2).map((r, i) => ({
      ...r,
      props: { [TAGS.id]: i === 0 ? ['o1', 'o2'] : ['o2'] },
    }));
    const change = planSetOptions(
      withTags,
      base,
      TAGS.id,
      [{ id: 'o1', name: 'one', color: 'blue' }],
      2,
    );
    const result = apply(base, change);
    expect(result[0]?.props[TAGS.id]).toEqual(['o1']);
    expect(result[1]?.props[TAGS.id]).toBeUndefined();
  });

  it('adds properties to every view, reorders columns, keeps the last view', () => {
    const extra: Property = { id: 'extra', name: 'Extra', type: 'text' };
    const added = planAddProperty(META, extra).meta as DatabaseMeta;
    const viewId = added.views[0]?.id ?? '';
    expect(added.views[0]?.visibleProps).toContain('extra');
    const moved = planMoveProperty(added, viewId, 'extra', 0).meta as DatabaseMeta;
    expect(viewColumns(moved, moved.views[0] as never).map((p) => p.id)[1]).toBe('extra');
    expect(planMoveProperty(added, viewId, TITLE.id, 3).meta).toBeUndefined();
    expect(planDeleteView(added, viewId).meta).toBeUndefined();
  });
});

describe('type coercion', () => {
  const text: Property = { id: 'p', name: 'p', type: 'text' };
  const make = (values: Array<string | null>): Page[] =>
    values.map((v, i) => makePage({ id: `c${i}`, props: v === null ? {} : { p: v } }));

  it('text → number parses loosely (Persian digits) and reports lossy rows', () => {
    const plan = planCoercion(text, 'number', make(['12', '۳٫۵', 'abc', null]), makeId);
    expect([...plan.values.values()]).toEqual([12, 3.5, null]);
    expect(plan.lossyCount).toBe(1);
  });

  it('text → select creates options from distinct values; multiSelect splits on commas', () => {
    const rowsIn = make(['red', 'Red', 'blue, green']);
    const select = planCoercion(text, 'select', rowsIn, makeId);
    expect(select.property.options?.map((o) => o.name)).toEqual(['red', 'blue, green']);
    const multi = planCoercion(text, 'multiSelect', rowsIn, makeId);
    expect(multi.property.options?.map((o) => o.name)).toEqual(['red', 'blue', 'green']);
    expect(multi.lossyCount).toBe(0);
  });

  it('select ↔ multiSelect keeps options; multiSelect → select is lossy for several tags', () => {
    const multi: Property = {
      id: 'm',
      name: 'm',
      type: 'multiSelect',
      options: [
        { id: 'x', name: 'X', color: 'red' },
        { id: 'y', name: 'Y', color: 'blue' },
      ],
    };
    const data = [
      makePage({ id: 'r1', props: { m: ['x', 'y'] } }),
      makePage({ id: 'r2', props: { m: ['y'] } }),
    ];
    const plan = planCoercion(multi, 'select', data, makeId);
    expect(plan.property.options).toEqual(multi.options);
    expect(plan.values.get('r1')).toBe('x');
    expect(plan.lossyCount).toBe(1);
    const back = planCoercion(
      { ...multi, type: 'select' },
      'multiSelect',
      [makePage({ id: 'r', props: { m: 'x' } })],
      makeId,
    );
    expect(back.values.get('r')).toEqual(['x']);
  });

  it('anything → text is lossless; → created time drops values; title is not convertible', () => {
    const number: Property = { id: 'n', name: 'n', type: 'number' };
    const data = [makePage({ id: 'r', props: { n: 42 } })];
    const toText = planCoercion(number, 'text', data, makeId);
    expect(toText.values.get('r')).toBe('42');
    expect(toText.lossyCount).toBe(0);
    expect(planCoercion(number, 'createdTime', data, makeId).lossyCount).toBe(1);
    expect(() => planCoercion(TITLE, 'text', [], makeId)).toThrow();
  });

  it('planConvertProperty rewrites rows and drops filters of the converted column', () => {
    const meta = planAddProperty(META, text).meta as DatabaseMeta;
    const withFilter = planUpdateView(meta, meta.views[0]?.id ?? '', {
      filter: { mode: 'and', items: [{ propId: 'p', op: 'contains', value: 'x' }] },
    }).meta as DatabaseMeta;
    const result = planConvertProperty(withFilter, make(['7']), 'p', 'number', 1, makeId);
    expect(result?.change.upsert[0]?.props['p']).toBe(7);
    expect(result?.change.meta?.views[0]?.filter.items).toEqual([]);
  });
});

describe('TSV and paste', () => {
  it('round-trips arbitrary grids, including tabs, quotes and newlines (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.string({ maxLength: 8 }), { minLength: 2, maxLength: 4 }), {
          minLength: 1,
          maxLength: 5,
        }),
        (grid) => {
          expect(parseTsv(serializeTsv(grid))).toEqual(grid);
        },
      ),
    );
    expect(parseTsv('a\tb\r\nc\td\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseTsv('"x\ty"\t"he said ""hi"""')).toEqual([['x\ty', 'he said "hi"']]);
  });

  it('formats and parses cells per type', () => {
    const status = STATUS.options?.[2];
    expect(cellToText(STATUS, status?.id ?? null)).toBe('Done');
    expect(textToCell(STATUS, 'done').value).toBe(status?.id);
    expect(textToCell(STATUS, 'nope').value).toBeUndefined();
    expect(textToCell(TAGS, 'a, b').createOptions).toEqual(['a', 'b']);
    expect(textToCell(DATE, '2024/5/3').value).toBe('2024-05-03');
    expect(textToCell(DATE, '2024-05-03 → 2024-05-09').value).toEqual({
      start: '2024-05-03',
      end: '2024-05-09',
    });
    expect(textToCell({ id: 'n', name: 'n', type: 'number' }, '۱٬۲۰۰').value).toBe(1200);
    expect(textToCell({ id: 'c', name: 'c', type: 'checkbox' }, 'TRUE').value).toBe(true);
  });

  it('copies a rectangle and pastes a spreadsheet block: updates, appended rows, new options', () => {
    const base = rows(2);
    const columns = [TITLE, TAGS, STATUS];
    const result = planPaste({
      meta: META,
      columns,
      rows: base,
      liveRows: base,
      start: { row: 1, col: 0 },
      grid: [
        ['Changed', 'urgent, home', 'in progress'],
        ['Brand new', 'work', 'Done'],
        ['Third', '', 'bogus'],
      ],
      now: 7,
      makeId,
    });
    expect(result.rowsAdded).toBe(2);
    expect(result.optionsCreated).toBe(3);
    expect(result.skipped).toBe(1);
    const meta = result.change.meta as DatabaseMeta;
    const tags = meta.properties.find((p) => p.id === TAGS.id);
    expect(tags?.options?.map((o) => o.name)).toEqual(['urgent', 'home', 'work']);
    const after = apply(base, result.change);
    expect(after.map((r) => r.title)).toEqual(['Row 0', 'Changed', 'Brand new', 'Third']);
    expect(after[2]?.props[STATUS.id]).toBe(STATUS.options?.[2]?.id);
    const pastedColumns = [TITLE, tags as Property, STATUS];
    expect(copyRect(after, pastedColumns, { r0: 1, r1: 2, c0: 0, c1: 2 }).split('\n')).toEqual([
      'Changed\turgent, home\tIn progress',
      'Brand new\twork\tDone',
    ]);
  });

  it('fills a selected range with a single copied value', () => {
    const base = rows(3);
    const result = planPaste({
      meta: META,
      columns: [TITLE],
      rows: base,
      liveRows: base,
      start: { row: 0, col: 0 },
      fillRect: { r0: 0, r1: 2, c0: 0, c1: 0 },
      grid: [['Same']],
      now: 1,
      makeId,
    });
    expect(apply(base, result.change).map((r) => r.title)).toEqual(['Same', 'Same', 'Same']);
  });
});

describe('history', () => {
  it('undoes and redoes in order, drops the redo branch on a new command, caps its size', () => {
    const log: string[] = [];
    const history = createHistory(2);
    const cmd = (name: string) => ({
      label: name,
      undo: () => log.push(`undo ${name}`),
      redo: () => log.push(`redo ${name}`),
    });
    history.push(cmd('a'));
    history.push(cmd('b'));
    history.push(cmd('c')); // evicts 'a'
    expect(history.undoLabel).toBe('c');
    history.undo();
    history.undo();
    expect(history.undo()).toBeNull();
    expect(history.redoLabel).toBe('b');
    history.redo();
    history.push(cmd('d'));
    expect(history.canRedo).toBe(false);
    expect(log).toEqual(['undo c', 'undo b', 'redo b']);
    const seen: number[] = [];
    history.subscribe(() => seen.push(history.version));
    history.undo();
    expect(seen).toHaveLength(1);
  });
});
