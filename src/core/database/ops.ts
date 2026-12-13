import {
  hasOptions,
  isFilterGroup,
  isReadOnlyType,
  type DatabaseMeta,
  type Filter,
  type FilterGroup,
  type Property,
  type PropType,
  type SelectOption,
  type View,
} from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { generateNKeysBetween } from '../lib/fractionalIndex';
import { planArchive } from '../lib/pageOps';
import type { TreeIndex } from '../lib/tree';
import { validatePropValue } from '../query/validate';
import { getCellValue } from '../query/values';
import { planCoercion } from './coerce';

/**
 * Every database mutation is a pure function returning a `Change`: whole records to write and ids
 * to delete, plus the new `DatabaseMeta` when the schema/views changed. The store applies a Change
 * atomically (memory + one IndexedDB transaction) and derives the undo entry by `invertChange`.
 * Nothing in this file touches React, Zustand or Dexie.
 */
export interface Change {
  upsert: Page[];
  remove: ID[];
  meta?: DatabaseMeta;
  /**
   * Further database definitions written in the same transaction (phase 6A): a two-way relation
   * adds a mirrored property to the TARGET database, so one edit can touch two metas.
   */
  extraMetas?: DatabaseMeta[];
}

export const NO_CHANGE: Change = { upsert: [], remove: [] };

export function isEmptyChange(change: Change): boolean {
  return (
    change.upsert.length === 0 &&
    change.remove.length === 0 &&
    change.meta === undefined &&
    (change.extraMetas?.length ?? 0) === 0
  );
}

export function mergeChanges(...changes: Change[]): Change {
  const upsert = new Map<ID, Page>();
  const remove = new Set<ID>();
  let meta: DatabaseMeta | undefined;
  const extra = new Map<ID, DatabaseMeta>();
  for (const change of changes) {
    for (const page of change.upsert) upsert.set(page.id, page);
    for (const id of change.remove) remove.add(id);
    if (change.meta) meta = change.meta;
    for (const m of change.extraMetas ?? []) extra.set(m.pageId, m);
  }
  if (meta) extra.delete(meta.pageId);
  return {
    upsert: [...upsert.values()],
    remove: [...remove],
    ...(meta ? { meta } : {}),
    ...(extra.size > 0 ? { extraMetas: [...extra.values()] } : {}),
  };
}

/** The change that restores the previous versions of everything `change` touches. */
export function invertChange(
  change: Change,
  getPage: (id: ID) => Page | undefined,
  getMeta: (pageId: ID) => DatabaseMeta | undefined,
): Change {
  const upsert: Page[] = [];
  const remove: ID[] = [];
  for (const page of change.upsert) {
    const previous = getPage(page.id);
    if (previous) upsert.push(previous);
    else remove.push(page.id);
  }
  for (const id of change.remove) {
    const previous = getPage(id);
    if (previous) upsert.push(previous);
  }
  const previousMeta = change.meta ? getMeta(change.meta.pageId) : undefined;
  const previousExtra = (change.extraMetas ?? []).flatMap((m) => {
    const before = getMeta(m.pageId);
    return before ? [before] : [];
  });
  return {
    upsert,
    remove,
    ...(previousMeta ? { meta: previousMeta } : {}),
    ...(previousExtra.length > 0 ? { extraMetas: previousExtra } : {}),
  };
}

// ---------------------------------------------------------------- rows

export interface NewRowInit {
  title?: string;
  props?: Record<ID, PropValue>;
}

function makeRow(databaseId: ID, id: ID, order: string, init: NewRowInit, now: number): Page {
  return {
    id,
    parentId: databaseId,
    kind: 'page',
    title: init.title ?? '',
    icon: null,
    cover: null,
    order,
    content: null,
    props: { ...(init.props ?? {}) },
    isFavorite: false,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Inserts rows. `afterId`: undefined = append, null = prepend, an id = directly after that row.
 * `liveRows` must be sorted by manual order.
 */
export function planAddRows(
  meta: DatabaseMeta,
  liveRows: readonly Page[],
  inits: readonly NewRowInit[],
  options: { afterId?: ID | null; now: number; makeId: () => ID },
): Change {
  if (inits.length === 0) return NO_CHANGE;
  let prev: Page | undefined;
  let next: Page | undefined;
  if (options.afterId === undefined) {
    prev = liveRows[liveRows.length - 1];
  } else if (options.afterId === null) {
    next = liveRows[0];
  } else {
    const at = liveRows.findIndex((r) => r.id === options.afterId);
    prev = liveRows[at];
    next = liveRows[at + 1];
  }
  const keys = generateNKeysBetween(prev?.order ?? null, next?.order ?? null, inits.length);
  const upsert = inits.map((init, i) =>
    makeRow(meta.pageId, options.makeId(), keys[i] ?? '', init, options.now),
  );
  return { upsert, remove: [] };
}

export interface CellEdit {
  rowId: ID;
  propId: ID;
  value: PropValue;
}

function withProp(page: Page, prop: Property, value: PropValue, now: number): Page {
  if (prop.type === 'title')
    return { ...page, title: typeof value === 'string' ? value : '', updatedAt: now };
  const props = { ...page.props };
  if (value === null) delete props[prop.id];
  else props[prop.id] = value;
  return { ...page, props, updatedAt: now };
}

/** Applies cell edits; invalid or read-only edits are ignored (reported through `skipped`). */
export function planSetCells(
  meta: DatabaseMeta,
  getRow: (id: ID) => Page | undefined,
  edits: readonly CellEdit[],
  now: number,
): Change & { skipped: number } {
  const byId = new Map(meta.properties.map((p) => [p.id, p]));
  const working = new Map<ID, Page>();
  let skipped = 0;
  for (const edit of edits) {
    const prop = byId.get(edit.propId);
    const row = working.get(edit.rowId) ?? getRow(edit.rowId);
    if (!prop || !row || isReadOnlyType(prop.type) || !validatePropValue(prop, edit.value).valid) {
      skipped += 1;
      continue;
    }
    if (getCellValue(row, prop) === edit.value && prop.type !== 'multiSelect') {
      continue; // unchanged: no write, no undo entry noise
    }
    working.set(edit.rowId, withProp(row, prop, edit.value, now));
  }
  return { upsert: [...working.values()], remove: [], skipped };
}

export function planDuplicateRows(
  liveRows: readonly Page[],
  ids: readonly ID[],
  options: { now: number; makeId: () => ID; suffix: string },
): Change {
  const wanted = new Set(ids);
  const upsert: Page[] = [];
  liveRows.forEach((row, index) => {
    if (!wanted.has(row.id)) return;
    const [key] = generateNKeysBetween(row.order, liveRows[index + 1]?.order ?? null, 1);
    upsert.push({
      ...row,
      id: options.makeId(),
      order: key ?? row.order,
      title: `${row.title} ${options.suffix}`.trim(),
      props: { ...row.props },
      isFavorite: false,
      createdAt: options.now,
      updatedAt: options.now,
    });
  });
  return { upsert, remove: [] };
}

/** Soft-delete (Trash) including each row's sub-pages, so nothing becomes an orphan. */
export function planArchiveRows(index: TreeIndex, ids: readonly ID[], now: number): Change {
  const upsert = new Map<ID, Page>();
  for (const id of ids) {
    for (const page of planArchive(index, id, now)) upsert.set(page.id, page);
  }
  return { upsert: [...upsert.values()], remove: [] };
}

/** Moves a row before `beforeId` (null = to the end). `liveRows` must be in manual order. */
export function planMoveRow(
  liveRows: readonly Page[],
  id: ID,
  beforeId: ID | null,
  now: number,
): Change {
  const row = liveRows.find((r) => r.id === id);
  if (!row || beforeId === id) return NO_CHANGE;
  const others = liveRows.filter((r) => r.id !== id);
  const at = beforeId === null ? others.length : others.findIndex((r) => r.id === beforeId);
  if (at < 0) return NO_CHANGE;
  const [key] = generateNKeysBetween(others[at - 1]?.order ?? null, others[at]?.order ?? null, 1);
  if (key === undefined || key === row.order) return NO_CHANGE;
  return { upsert: [{ ...row, order: key, updatedAt: now }], remove: [] };
}

// ---------------------------------------------------------------- properties & views

function withMeta(
  meta: DatabaseMeta,
  next: Partial<Pick<DatabaseMeta, 'properties' | 'views'>>,
): Change {
  return { upsert: [], remove: [], meta: { ...meta, ...next } };
}

function mapFilters(group: FilterGroup, keep: (filter: Filter) => boolean): FilterGroup {
  const items: (Filter | FilterGroup)[] = [];
  for (const item of group.items) {
    if (isFilterGroup(item)) items.push(mapFilters(item, keep));
    else if (keep(item)) items.push(item);
  }
  return { mode: group.mode, items };
}

function viewWithout(view: View, propId: ID): View {
  const next: View = {
    ...view,
    filter: mapFilters(view.filter, (f) => f.propId !== propId),
    sorts: view.sorts.filter((s) => s.propId !== propId),
    groupBy: view.groupBy === propId ? null : view.groupBy,
    visibleProps: view.visibleProps.filter((id) => id !== propId),
    propOrder: view.propOrder.filter((id) => id !== propId),
  };
  if (view.calcs)
    next.calcs = Object.fromEntries(Object.entries(view.calcs).filter(([id]) => id !== propId));
  if (view.boardConfig) {
    next.boardConfig = {
      ...view.boardConfig,
      cardProps: view.boardConfig.cardProps.filter((id) => id !== propId),
    };
  }
  return next;
}

export function planAddProperty(meta: DatabaseMeta, prop: Property): Change {
  return withMeta(meta, {
    properties: [...meta.properties, prop],
    views: meta.views.map((v) => ({
      ...v,
      visibleProps: [...v.visibleProps, prop.id],
      propOrder: [...v.propOrder, prop.id],
    })),
  });
}

export type PropertyPatch = Partial<
  Pick<Property, 'name' | 'numberFormat' | 'dateIncludeTime' | 'reminderMinutes' | 'width' | 'formula' | 'rollup' | 'relation'>
>;

export function planUpdateProperty(meta: DatabaseMeta, propId: ID, patch: PropertyPatch): Change {
  return withMeta(meta, {
    properties: meta.properties.map((p) => (p.id === propId ? { ...p, ...patch } : p)),
  });
}

function stripValues(
  rows: readonly Page[],
  prop: Property,
  now: number,
  map?: (value: PropValue) => PropValue,
): Page[] {
  const out: Page[] = [];
  for (const row of rows) {
    const value = row.props[prop.id];
    if (value === undefined) continue;
    const next = map ? map(value) : null;
    const props = { ...row.props };
    if (next === null) delete props[prop.id];
    else props[prop.id] = next;
    out.push({ ...row, props, updatedAt: now });
  }
  return out;
}

/** Replaces a property's options; rows pointing at removed options lose that value. */
export function planSetOptions(
  meta: DatabaseMeta,
  allRows: readonly Page[],
  propId: ID,
  options: SelectOption[],
  now: number,
): Change {
  const prop = meta.properties.find((p) => p.id === propId);
  if (!prop || !hasOptions(prop.type)) return NO_CHANGE;
  const keep = new Set(options.map((o) => o.id));
  const upsert = stripValues(allRows, prop, now, (value) => {
    if (typeof value === 'string') return keep.has(value) ? value : null;
    if (Array.isArray(value)) {
      const kept = value.filter((id) => keep.has(id));
      return kept.length > 0 ? kept : null;
    }
    return value;
  }).filter((row) => {
    // Only write rows whose value actually changed.
    const before = allRows.find((r) => r.id === row.id)?.props[propId];
    return JSON.stringify(before) !== JSON.stringify(row.props[propId]);
  });
  return {
    ...withMeta(meta, {
      properties: meta.properties.map((p) => (p.id === propId ? { ...p, options } : p)),
    }),
    upsert,
  };
}

export function planDeleteProperty(
  meta: DatabaseMeta,
  allRows: readonly Page[],
  propId: ID,
  now: number,
): Change {
  const prop = meta.properties.find((p) => p.id === propId);
  if (!prop || prop.type === 'title') return NO_CHANGE;
  return {
    ...withMeta(meta, {
      properties: meta.properties.filter((p) => p.id !== propId),
      views: meta.views.map((v) => viewWithout(v, propId)),
    }),
    upsert: stripValues(allRows, prop, now),
  };
}

/** Duplicates a column with its values. A title column is duplicated as a plain text column. */
export function planDuplicateProperty(
  meta: DatabaseMeta,
  allRows: readonly Page[],
  propId: ID,
  copy: { id: ID; name: string },
  now: number,
): Change {
  const source = meta.properties.find((p) => p.id === propId);
  if (!source) return NO_CHANGE;
  const type: PropType = source.type === 'title' ? 'text' : source.type;
  const prop: Property = { ...source, ...copy, type };
  if (source.options) prop.options = source.options.map((o) => ({ ...o }));
  const add = planAddProperty(meta, prop);
  const upsert: Page[] = [];
  for (const row of allRows) {
    const value = source.type === 'title' ? row.title : row.props[source.id];
    if (value === undefined || value === null || value === '') continue;
    if (isReadOnlyType(source.type)) continue;
    upsert.push({ ...row, props: { ...row.props, [copy.id]: value }, updatedAt: now });
  }
  return { ...add, upsert };
}

export function planConvertProperty(
  meta: DatabaseMeta,
  allRows: readonly Page[],
  propId: ID,
  to: PropType,
  now: number,
  makeId: () => ID,
): { change: Change; lossyCount: number } | null {
  const prop = meta.properties.find((p) => p.id === propId);
  if (!prop) return null;
  const plan = planCoercion(prop, to, allRows, makeId);
  const upsert: Page[] = [];
  const target = plan.property;
  for (const row of allRows) {
    const had = row.props[propId] !== undefined;
    const next = plan.values.get(row.id);
    if (!had && next === undefined) continue;
    const props = { ...row.props };
    if (next === undefined || next === null || isReadOnlyType(to)) delete props[propId];
    else props[propId] = next;
    upsert.push({ ...row, props, updatedAt: now });
  }
  const change = withMeta(meta, {
    properties: meta.properties.map((p) => (p.id === propId ? target : p)),
    // Filters and footer calculations are type-specific, so they are dropped for the converted
    // column; sorts and visibility survive (every type has a comparator).
    views: meta.views.map((v) => {
      const { calcs, ...rest } = v;
      const next: View = { ...rest, filter: mapFilters(v.filter, (f) => f.propId !== propId) };
      if (calcs)
        next.calcs = Object.fromEntries(Object.entries(calcs).filter(([id]) => id !== propId));
      return next;
    }),
  });
  return { change: { ...change, upsert }, lossyCount: plan.lossyCount };
}

export function planUpdateView(
  meta: DatabaseMeta,
  viewId: ID,
  patch: Partial<Omit<View, 'id'>>,
): Change {
  return withMeta(meta, {
    views: meta.views.map((v) => (v.id === viewId ? { ...v, ...patch } : v)),
  });
}

export function planAddView(meta: DatabaseMeta, view: View): Change {
  return withMeta(meta, { views: [...meta.views, view] });
}

export function planDuplicateView(
  meta: DatabaseMeta,
  viewId: ID,
  copy: { id: ID; name: string },
): Change {
  const source = meta.views.find((v) => v.id === viewId);
  if (!source) return NO_CHANGE;
  const at = meta.views.indexOf(source);
  const views = [...meta.views];
  views.splice(at + 1, 0, structuredClone({ ...source, ...copy }));
  return withMeta(meta, { views });
}

export function planDeleteView(meta: DatabaseMeta, viewId: ID): Change {
  if (meta.views.length <= 1) return NO_CHANGE; // a database always keeps at least one view
  return withMeta(meta, { views: meta.views.filter((v) => v.id !== viewId) });
}

/** Moves a column inside one view's order (the title column is fixed first and not movable). */
export function planMoveProperty(
  meta: DatabaseMeta,
  viewId: ID,
  propId: ID,
  toIndex: number,
): Change {
  const view = meta.views.find((v) => v.id === viewId);
  const title = meta.properties.find((p) => p.type === 'title');
  if (!view || propId === title?.id) return NO_CHANGE;
  const order = [...view.propOrder, ...meta.properties.map((p) => p.id)].filter(
    (id, i, all) => all.indexOf(id) === i && id !== title?.id,
  );
  const from = order.indexOf(propId);
  if (from < 0) return NO_CHANGE;
  order.splice(from, 1);
  order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, propId);
  return planUpdateView(meta, viewId, { propOrder: order });
}

export function planSetVisible(
  meta: DatabaseMeta,
  viewId: ID,
  propId: ID,
  visible: boolean,
): Change {
  const view = meta.views.find((v) => v.id === viewId);
  if (!view) return NO_CHANGE;
  const rest = view.visibleProps.filter((id) => id !== propId);
  return planUpdateView(meta, viewId, { visibleProps: visible ? [...rest, propId] : rest });
}
