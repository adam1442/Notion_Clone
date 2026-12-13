import { describe, expect, it } from 'vitest';
import type { Change } from '../database/ops';
import type { DatabaseMeta, Property } from '../model/database';
import type { ID, Page } from '../model/types';
import { deriveAllEdges } from '../relations/edges';
import { planAddRelation, planCleanupReferences, planSetRelation, type RelWorld } from '../relations/plan';
import { Computer, type ComputeWorld } from './materialize';

const ctx = { nowMs: Date.UTC(2024, 0, 1), locale: 'en' as const };
const page = (id: ID, parentId: ID | null, title: string, props: Page['props'] = {}): Page => ({
  id,
  parentId,
  kind: 'page',
  title,
  icon: null,
  cover: null,
  order: id,
  content: null,
  props,
  isFavorite: false,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
});
const meta = (pageId: ID, properties: Property[]): DatabaseMeta => ({ pageId, properties, views: [] });
const title: Property = { id: 'title', name: 'Name', type: 'title' };

function world(): { w: ComputeWorld & RelWorld; apply: (c: Change) => void } {
  const projects = meta('P', [
    title,
    { id: 'tasks', name: 'Tasks', type: 'relation', relation: { targetDatabaseId: 'T', reversePropId: 'proj' } },
    { id: 'total', name: 'Total', type: 'rollup', rollup: { relationPropId: 'tasks', targetPropId: 'hours', agg: 'sum' } },
    { id: 'cnt', name: 'Count', type: 'rollup', rollup: { relationPropId: 'tasks', targetPropId: 'hours', agg: 'count' } },
    { id: 'pct', name: 'Done', type: 'rollup', rollup: { relationPropId: 'tasks', targetPropId: 'done', agg: 'percentChecked' } },
    { id: 'first', name: 'First', type: 'rollup', rollup: { relationPropId: 'tasks', targetPropId: 'due', agg: 'earliest' } },
    { id: 'dbl', name: 'Double', type: 'formula', formula: { expression: 'prop("Total") * 2' } },
  ]);
  const tasks = meta('T', [
    title,
    { id: 'hours', name: 'Hours', type: 'number' },
    { id: 'done', name: 'Done', type: 'checkbox' },
    { id: 'due', name: 'Due', type: 'date' },
    { id: 'proj', name: 'Project', type: 'relation', relation: { targetDatabaseId: 'P', reversePropId: 'tasks' } },
    { id: 'tripled', name: 'Tripled', type: 'formula', formula: { expression: 'prop("Hours") * 3' } },
    { id: 'roll3', name: 'T3', type: 'rollup', rollup: { relationPropId: 'proj', targetPropId: 'cnt', agg: 'max' } },
  ]);
  const pages: Record<ID, Page> = {
    P: { ...page('P', null, 'Projects'), kind: 'database' },
    T: { ...page('T', null, 'Tasks'), kind: 'database' },
    p1: page('p1', 'P', 'Alpha'),
    t1: page('t1', 'T', 'One', { hours: 2, done: true, due: '2024-05-02' }),
    t2: page('t2', 'T', 'Two', { hours: 3, done: false, due: '2024-05-01' }),
    t3: page('t3', 'T', 'Three', { hours: 5, done: true }),
  };
  const w = {
    metas: { P: projects, T: tasks } as Record<ID, DatabaseMeta>,
    pages,
    rowsOf: (db: ID): readonly Page[] => Object.values(w.pages).filter((p) => p.parentId === db),
  };
  const apply = (c: Change): void => {
    for (const p of c.upsert) w.pages[p.id] = p;
    for (const id of c.remove) delete w.pages[id];
    for (const m of [...(c.meta ? [c.meta] : []), ...(c.extraMetas ?? [])]) w.metas[m.pageId] = m;
  };
  return { w, apply };
}

describe('relations', () => {
  it('two-way relation keeps both sides in sync (and is undoable by snapshot)', () => {
    const { w, apply } = world();
    apply(planSetRelation(w, 'p1', 'tasks', ['t1', 't2'], 5));
    expect(w.pages['t1']?.props['proj']).toEqual(['p1']);
    apply(planSetRelation(w, 'p1', 'tasks', ['t2'], 6));
    expect(w.pages['t1']?.props['proj']).toBeUndefined();
    expect(w.pages['t2']?.props['proj']).toEqual(['p1']);
    // setting from the other side updates the first side
    apply(planSetRelation(w, 't3', 'proj', ['p1'], 7));
    expect(w.pages['p1']?.props['tasks']).toEqual(['t2', 't3']);
  });

  it('ignores ids that are not linkable and is a no-op when unchanged', () => {
    const { w } = world();
    expect(planSetRelation(w, 'p1', 'tasks', ['nope', 'p1'], 1).upsert).toEqual([]);
  });

  it('cleans references to deleted rows', () => {
    const { w, apply } = world();
    apply(planSetRelation(w, 'p1', 'tasks', ['t1', 't2'], 5));
    const change = planCleanupReferences(w, ['t1'], 9);
    expect(change.upsert.map((p) => p.id)).toEqual(['p1']);
    apply(change);
    expect(w.pages['p1']?.props['tasks']).toEqual(['t2']);
  });

  it('adds a mirrored property when creating a two-way relation', () => {
    const { w } = world();
    const source = meta('P', [title]);
    const c = planAddRelation(w, source, {
      prop: { id: 'x', name: 'X', type: 'relation' },
      targetDatabaseId: 'T',
      reverse: { id: 'y', name: 'Y' },
    });
    expect(c.meta?.properties.at(-1)?.relation).toEqual({ targetDatabaseId: 'T', reversePropId: 'y' });
    expect(c.extraMetas?.[0]?.properties.at(-1)?.relation).toEqual({ targetDatabaseId: 'P', reversePropId: 'x' });
  });

  it('derives index edges from pages', () => {
    const { w, apply } = world();
    apply(planSetRelation(w, 'p1', 'tasks', ['t1', 't2'], 5));
    const edges = deriveAllEdges(Object.values(w.pages), Object.values(w.metas));
    expect(edges.filter((e) => e.toRowId === 'p1').map((e) => e.fromRowId).sort()).toEqual(['t1', 't2']);
    expect(edges).toHaveLength(4);
  });
});

describe('computed overlay', () => {
  it('rollups and formulas (also formula over rollup and rollup over formula)', () => {
    const { w, apply } = world();
    apply(planSetRelation(w, 'p1', 'tasks', ['t1', 't2', 't3'], 5));
    const c = new Computer();
    const m = c.materialize('P', w.rowsOf('P'), w, ctx);
    const p1 = m.rows.find((r) => r.id === 'p1');
    expect(p1?.props['total']).toBe(10);
    expect(p1?.props['cnt']).toBe(3);
    expect(p1?.props['pct']).toBeCloseTo(66.666, 2);
    expect(p1?.props['first']).toBe('2024-05-01');
    expect(p1?.props['dbl']).toBe(20);
    expect(m.properties.find((p) => p.id === 'dbl')?.derivedType).toBe('number');
    expect(m.properties.find((p) => p.id === 'first')?.derivedType).toBe('date');
    const t = c.materialize('T', w.rowsOf('T'), w, ctx);
    expect(t.rows.find((r) => r.id === 't1')?.props['tripled']).toBe(6);
    expect(t.rows.find((r) => r.id === 't1')?.props['roll3']).toBe(3);
  });

  it('archived rows are excluded and unchanged rows keep their identity', () => {
    const { w, apply } = world();
    apply(planSetRelation(w, 'p1', 'tasks', ['t1', 't2'], 5));
    const c = new Computer();
    const first = c.materialize('T', w.rowsOf('T'), w, ctx).rows;
    const second = c.materialize('T', w.rowsOf('T'), w, ctx).rows;
    expect(second.every((row, i) => row === first[i])).toBe(true);
    apply({ upsert: [{ ...(w.pages['t2'] as Page), archivedAt: 3 }], remove: [] });
    expect(c.materialize('P', w.rowsOf('P'), w, ctx).rows[0]?.props['cnt']).toBe(1);
  });
});

describe('formula performance (10k rows x 5 formulas)', () => {
  it('incrementally recomputes an edited row quickly', () => {
    const props: Property[] = [
      title,
      { id: 'a', name: 'A', type: 'number' },
      { id: 'b', name: 'B', type: 'number' },
      { id: 'f1', name: 'F1', type: 'formula', formula: { expression: 'prop("A") * prop("B")' } },
      { id: 'f2', name: 'F2', type: 'formula', formula: { expression: 'round(prop("F1") / 3, 2)' } },
      { id: 'f3', name: 'F3', type: 'formula', formula: { expression: 'if(prop("F2") > 10, "high", "low")' } },
      { id: 'f4', name: 'F4', type: 'formula', formula: { expression: 'concat(prop("Name"), " #", toText(prop("A")))' } },
      { id: 'f5', name: 'F5', type: 'formula', formula: { expression: 'prop("B") + 1' } },
    ];
    const rows: Page[] = Array.from({ length: 10_000 }, (_, i) => page(`r${i}`, 'D', `Row ${i}`, { a: i, b: i % 7 }));
    const w: ComputeWorld = { metas: { D: meta('D', props) }, pages: {}, rowsOf: () => rows };
    const c = new Computer();
    const t0 = performance.now();
    c.materialize('D', rows, w, ctx);
    const full = performance.now() - t0;

    const edited = rows.slice();
    edited[5000] = { ...(rows[5000] as Page), props: { a: 99, b: 3 }, updatedAt: 2 };
    const t1 = performance.now();
    const out = c.materialize('D', edited, w, ctx);
    const incremental = performance.now() - t1;
    expect(out.rows[5000]?.props['f1']).toBe(297);
    expect(out.rows[5000]?.props['f5']).toBe(4);
    console.info(`[perf] 10k x 5 formulas: full ${full.toFixed(1)} ms, one-cell edit ${incremental.toFixed(2)} ms`);
    expect(incremental).toBeLessThan(30);
  });
});
