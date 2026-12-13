import { valueToText } from '../database/coerce';
import {
  dependentsOf,
  evaluateRow,
  planFormulas,
  type FormulaPlan,
} from '../formula/analyze';
import { dateToIso, parseIsoDate, wallClock } from '../formula/dates';
import { toText, type EvalContext } from '../formula/functions';
import {
  T_ANY,
  T_BOOLEAN,
  T_DATE,
  T_NUMBER,
  T_STRING,
  isFDate,
  isList,
  listOf,
  type FType,
  type FValue,
} from '../formula/types';
import {
  isComputedType,
  type DatabaseMeta,
  type Property,
  type PropType,
  type RollupAgg,
} from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { relationIds } from '../relations/edges';
import { getCellValue, isEmptyValue, toDateSpan } from '../query/values';

/**
 * Computed columns (phase 6A): rollups and formulas are never stored. This module turns the stored
 * rows into an OVERLAY: copies of the rows whose `props` also contain the computed values, plus
 * "effective" properties whose `derivedType` tells filters, sorts, groups, calculations and cells
 * how to treat them. The query engine therefore needed no changes beyond reading the effective
 * type, and board cards / list rows / table cells all work with computed columns for free.
 *
 * Caching: results are memoised per row by object identity (rows are immutable). When a row
 * changes only the formulas that transitively read the changed properties are recomputed
 * (`dependentsOf`); rows whose inputs did not change are returned as the very same object, which
 * keeps React memoisation intact.
 */

export interface ComputeWorld {
  metas: Readonly<Record<ID, DatabaseMeta>>;
  pages: Readonly<Record<ID, Page>>;
  /** Live rows of a database in any order (only called for rollups that read computed targets). */
  rowsOf: (databaseId: ID) => readonly Page[];
}

export interface Materialized {
  rows: Page[];
  properties: Property[];
  plan: FormulaPlan | null;
}

export type DerivedKind = 'number' | 'date' | 'text' | 'checkbox';

export function rollupKind(agg: RollupAgg): DerivedKind {
  switch (agg) {
    case 'earliest':
    case 'latest':
      return 'date';
    case 'unique':
    case 'showOriginal':
      return 'text';
    default:
      return 'number';
  }
}

const KIND_TO_PROP: Record<DerivedKind, PropType> = {
  number: 'number',
  date: 'date',
  text: 'text',
  checkbox: 'checkbox',
};

export function derivedKindOfType(t: FType): DerivedKind {
  switch (t) {
    case 'number':
      return 'number';
    case 'boolean':
      return 'checkbox';
    case 'date':
      return 'date';
    default:
      return 'text';
  }
}

const KIND_FTYPE: Record<DerivedKind, FType> = {
  number: T_NUMBER,
  date: T_DATE,
  text: T_STRING,
  checkbox: T_BOOLEAN,
};

/** Static formula type of a non-formula property. */
function staticType(prop: Property): FType {
  switch (prop.type) {
    case 'number':
      return T_NUMBER;
    case 'checkbox':
      return T_BOOLEAN;
    case 'date':
    case 'createdTime':
    case 'updatedTime':
      return T_DATE;
    case 'multiSelect':
    case 'relation':
      return listOf(T_STRING);
    case 'rollup':
      return prop.rollup ? KIND_FTYPE[rollupKind(prop.rollup.agg)] : T_ANY;
    case 'formula':
      return T_ANY;
    default:
      return T_STRING;
  }
}

function toPropValue(v: FValue): PropValue {
  if (v === null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' || typeof v === 'boolean') return v;
  if (isFDate(v)) return dateToIso(v);
  return (v as readonly FValue[]).map(toText).join(', ');
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

interface RowCache {
  page: Page;
  out: Page;
  rollupSig: string;
  values: Map<ID, FValue>;
}
interface DbCache {
  key: string;
  plan: FormulaPlan;
  rows: Map<ID, RowCache>;
}

const MAX_DEPTH = 3;

export class Computer {
  private readonly caches = new Map<ID, DbCache>();

  /** Drops every cached result (tests, workspace switch). */
  reset(): void {
    this.caches.clear();
  }

  materialize(
    databaseId: ID,
    rows: readonly Page[],
    world: ComputeWorld,
    ctx: EvalContext,
    depth = 0,
  ): Materialized {
    const meta = world.metas[databaseId];
    if (!meta || !meta.properties.some((p) => isComputedType(p.type))) {
      return { rows: rows as Page[], properties: meta?.properties ?? [], plan: null };
    }
    const baseTypes = new Map<ID, FType>();
    for (const p of meta.properties) if (p.type !== 'formula') baseTypes.set(p.id, staticType(p));
    const key = JSON.stringify([
      meta.properties.map((p) => [p.id, p.name, p.type, p.formula?.expression, p.rollup, p.relation]),
      [...baseTypes].map(([id, t]) => [id, typeof t === 'string' ? t : 'list']),
    ]);
    let cache = this.caches.get(databaseId);
    if (!cache || cache.key !== key) {
      cache = { key, plan: planFormulas(meta.properties, baseTypes), rows: new Map() };
      this.caches.set(databaseId, cache);
    }
    const { plan } = cache;

    const properties = meta.properties.map((p): Property => {
      if (p.type === 'formula') {
        const kind = derivedKindOfType(plan.entries.get(p.id)?.type ?? T_ANY);
        return { ...p, derivedType: KIND_TO_PROP[kind] };
      }
      if (p.type === 'rollup' && p.rollup) {
        const kind = rollupKind(p.rollup.agg);
        return {
          ...p,
          derivedType: KIND_TO_PROP[kind],
          ...(p.rollup.agg === 'percentChecked' ? { numberFormat: 'percent' as const } : {}),
        };
      }
      return p.type === 'rollup' ? { ...p, derivedType: 'text' } : p;
    });

    const rollups = meta.properties.filter((p) => p.type === 'rollup');
    const rollupKinds = new Map(rollups.map((p) => [p.id, p.rollup ? rollupKind(p.rollup.agg) : 'text'] as const));
    const byId = new Map(meta.properties.map((p) => [p.id, p]));
    const titleId = meta.properties.find((p) => p.type === 'title')?.id;
    const createdId = meta.properties.find((p) => p.type === 'createdTime')?.id;
    const updatedId = meta.properties.find((p) => p.type === 'updatedTime')?.id;

    const out: Page[] = new Array<Page>(rows.length);
    rows.forEach((row, index) => {
      const rollupValues = new Map<ID, PropValue>();
      for (const p of rollups) rollupValues.set(p.id, this.rollup(row, p, meta, world, ctx, depth));
      const sig = rollupValues.size === 0 ? '' : JSON.stringify([...rollupValues.values()]);
      const cached = cache.rows.get(row.id);
      if (cached && cached.page === row && cached.rollupSig === sig) {
        out[index] = cached.out;
        return;
      }

      const read = (propId: ID): FValue => {
        const prop = byId.get(propId);
        return prop ? this.toFValue(prop, row, rollupValues, rollupKinds.get(propId), world) : null;
      };
      let values: Map<ID, FValue>;
      if (cached) {
        const changed = new Set<ID>();
        for (const id of new Set([...Object.keys(cached.page.props), ...Object.keys(row.props)])) {
          if (cached.page.props[id] !== row.props[id]) changed.add(id);
        }
        if (titleId && cached.page.title !== row.title) changed.add(titleId);
        if (createdId && cached.page.createdAt !== row.createdAt) changed.add(createdId);
        if (updatedId && cached.page.updatedAt !== row.updatedAt) changed.add(updatedId);
        if (cached.rollupSig !== sig) for (const id of rollupValues.keys()) changed.add(id);
        values = evaluateRow(plan, read, ctx, {
          only: dependentsOf(plan, changed),
          previous: cached.values,
        });
      } else {
        values = evaluateRow(plan, read, ctx);
      }

      const props: Record<ID, PropValue> = { ...row.props };
      for (const [id, v] of rollupValues) if (v !== null) props[id] = v;
      for (const [id, v] of values) {
        const pv = toPropValue(v);
        if (pv !== null) props[id] = pv;
      }
      const next: Page = { ...row, props };
      cache.rows.set(row.id, { page: row, out: next, rollupSig: sig, values });
      out[index] = next;
    });
    if (cache.rows.size > rows.length * 2 + 50) {
      const live = new Set(rows.map((r) => r.id));
      for (const id of cache.rows.keys()) if (!live.has(id)) cache.rows.delete(id);
    }
    return { rows: out, properties, plan };
  }

  private toFValue(
    prop: Property,
    row: Page,
    rollupValues: ReadonlyMap<ID, PropValue>,
    rollupKindOfProp: DerivedKind | undefined,
    world: ComputeWorld,
  ): FValue {
    const raw = prop.type === 'rollup' ? (rollupValues.get(prop.id) ?? null) : getCellValue(row, prop);
    switch (prop.type) {
      case 'title':
        return row.title;
      case 'text':
      case 'url':
        return typeof raw === 'string' ? raw : null;
      case 'number':
        return typeof raw === 'number' ? raw : null;
      case 'checkbox':
        return raw === true;
      case 'select':
      case 'status':
        return typeof raw === 'string' ? ((prop.options ?? []).find((o) => o.id === raw)?.name ?? null) : null;
      case 'multiSelect': {
        const ids = Array.isArray(raw) ? raw : [];
        return ids.map((id) => (prop.options ?? []).find((o) => o.id === id)?.name ?? '');
      }
      case 'date': {
        const span = toDateSpan(raw);
        return span ? parseIsoDate(span.start) : null;
      }
      case 'createdTime':
      case 'updatedTime':
        return typeof raw === 'number' ? wallClock(new Date(raw), true) : null;
      case 'relation':
        return relationIds(row, prop.id).flatMap((id) => {
          const target = world.pages[id];
          return target && target.archivedAt === null ? [target.title] : [];
        });
      case 'rollup':
        if (raw === null) return null;
        if (rollupKindOfProp === 'date') return typeof raw === 'string' ? parseIsoDate(raw) : null;
        return raw as FValue;
      default:
        return null;
    }
  }

  private rollup(
    row: Page,
    prop: Property,
    meta: DatabaseMeta,
    world: ComputeWorld,
    ctx: EvalContext,
    depth: number,
  ): PropValue {
    const cfg = prop.rollup;
    const relation = cfg ? meta.properties.find((p) => p.id === cfg.relationPropId) : undefined;
    if (!cfg || !relation || relation.type !== 'relation' || !relation.relation) return null;
    const targetDb = relation.relation.targetDatabaseId;
    const targetMeta = world.metas[targetDb];
    const targetProp = targetMeta?.properties.find((p) => p.id === cfg.targetPropId);
    if (!targetMeta || !targetProp) return null;

    const related = relationIds(row, relation.id).flatMap((id) => {
      const page = world.pages[id];
      return page && page.parentId === targetDb && page.archivedAt === null ? [page] : [];
    });

    // A computed target (formula / nested rollup) is read from the target database's own overlay.
    let source: readonly Page[] = related;
    if (isComputedType(targetProp.type)) {
      if (depth >= MAX_DEPTH) return null;
      const overlay = this.materialize(targetDb, world.rowsOf(targetDb), world, ctx, depth + 1);
      const byId = new Map(overlay.rows.map((r) => [r.id, r]));
      source = related.map((r) => byId.get(r.id) ?? r);
    }
    const effective: Property = targetProp.type === 'rollup' || targetProp.type === 'formula'
      ? { ...targetProp, type: targetProp.derivedType ?? 'text' }
      : targetProp;
    const vals = source.map((r) => getCellValue(r, targetProp));
    const numbers = vals.filter((v): v is number => typeof v === 'number');
    const texts = vals.map((v) => valueToText(effective, v) ?? '').filter((s) => s !== '');

    switch (cfg.agg) {
      case 'count':
        return related.length;
      case 'countValues':
        return vals.filter((v) => !isEmptyValue(v) && v !== false).length;
      case 'unique':
        return [...new Set(texts)].join(', ');
      case 'showOriginal':
        return texts.join(', ');
      case 'sum':
        return numbers.reduce((a, b) => a + b, 0);
      case 'avg':
        return numbers.length === 0 ? null : numbers.reduce((a, b) => a + b, 0) / numbers.length;
      case 'min':
        return numbers.length === 0 ? null : Math.min(...numbers);
      case 'max':
        return numbers.length === 0 ? null : Math.max(...numbers);
      case 'median':
        return numbers.length === 0 ? null : median(numbers);
      case 'earliest':
      case 'latest': {
        const starts = vals.flatMap((v) => {
          const span = toDateSpan(v);
          return span ? [span.start] : [];
        });
        if (starts.length === 0) return null;
        return starts.reduce((a, b) => ((cfg.agg === 'earliest' ? b < a : b > a) ? b : a));
      }
      case 'percentChecked':
        return related.length === 0 ? null : (vals.filter((v) => v === true).length / related.length) * 100; // percent points, see formatNumberValue
    }
  }
}

/** Shared instance: caches are keyed by database id and row identity, so sharing is safe. */
export const computer = new Computer();

export { isList };
