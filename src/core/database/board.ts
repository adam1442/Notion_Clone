import {
  canGroupBy,
  type DatabaseMeta,
  type DateBucket,
  type GroupConfig,
  type Property,
  type SelectOption,
  type TonalColor,
  type View,
} from '../model/database';
import type { CalendarKind, ID, Page, PropValue } from '../model/types';
import { addDaysIso, firstOfMonthIso, fromIso, monthOf, weekdayOf } from '../lib/calendar';
import { generateKeyBetween, generateNKeysBetween } from '../lib/fractionalIndex';
import { groupRows } from '../query/group';
import { getCellValue, toDateSpan } from '../query/values';
import { nextOptionColor } from './defaults';
import { NO_CHANGE, planSetCells, planSetOptions, type Change } from './ops';

/**
 * Board / list engine (phase 4). Pure functions only: grouping rows into columns, the per-view
 * manual order, and the planners that turn a drag, a quick-add or an option edit into a `Change`.
 * The React layer never decides *what* a drop means; it only reports where a card landed.
 */

/** Column key of the "no value" group. Option ids are nanoids, so they can never collide with it. */
export const NO_VALUE_KEY = '';
export const CHECKED_KEY = 'checked';
export const UNCHECKED_KEY = 'unchecked';

export type ColumnKind = 'none' | 'option' | 'checkbox' | 'date';

export interface BoardColumn {
  /** Stable key: option id, `checked`/`unchecked`, the bucket start date, or `''` (no value). */
  key: string;
  kind: ColumnKind;
  optionId: ID | null;
  /** Option name; null for none / checkbox / date columns (the UI formats those). */
  name: string | null;
  color: TonalColor | null;
  /** ISO date (Gregorian) where a date bucket starts. */
  bucketStart: string | null;
  rows: Page[];
}

export interface GroupOptions extends GroupConfig {
  calendar: CalendarKind;
  /** 0 = Sunday … 6 = Saturday. Used by the `week` bucket. */
  weekStart: number;
  hideEmptyGroups?: boolean;
}

/** Saturday for the Jalali calendar, Monday otherwise (matches how the date picker lays weeks out). */
export function weekStartFor(calendar: CalendarKind): number {
  return calendar === 'jalali' ? 6 : 1;
}

// ------------------------------------------------------------------ grouping property

/** The property a view groups by, or undefined when none is set or its type cannot be grouped. */
export function groupPropertyOf(meta: DatabaseMeta, view: View): Property | undefined {
  const prop = meta.properties.find((p) => p.id === view.groupBy);
  return prop && canGroupBy(prop.type) ? prop : undefined;
}

/** First select/status property (status preferred when it comes first): the default board grouping. */
export function pickGroupProperty(meta: DatabaseMeta): Property | undefined {
  return meta.properties.find((p) => p.type === 'select' || p.type === 'status');
}

// ------------------------------------------------------------------ date buckets

export function bucketStartOf(
  iso: string,
  bucket: DateBucket,
  calendar: CalendarKind,
  weekStart: number,
): string {
  const day = iso.slice(0, 10);
  if (bucket === 'day') return day;
  if (bucket === 'week') return addDaysIso(day, -((weekdayOf(day) - weekStart + 7) % 7));
  const { year, month } = monthOf(calendar, day);
  return firstOfMonthIso(calendar, year, month);
}

function dayDiff(a: string, b: string): number {
  const x = fromIso(a);
  const y = fromIso(b);
  return Math.round(
    (Date.UTC(y.year, y.month - 1, y.day) - Date.UTC(x.year, x.month - 1, x.day)) / 864e5,
  );
}

// ------------------------------------------------------------------ per-view order

/** Order key of a row inside one view: its own `viewOrder[viewId]`, else the database-wide `order`. */
export function orderKeyOf(row: Page, viewId: ID): string {
  return row.viewOrder?.[viewId] ?? row.order;
}

/** Stable sort by (view order key, id). Rows keep their relative order when keys tie. */
export function sortByViewOrder(rows: readonly Page[], viewId: ID): Page[] {
  return rows.slice().sort((a, b) => {
    const ka = orderKeyOf(a, viewId);
    const kb = orderKeyOf(b, viewId);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// ------------------------------------------------------------------ columns

/**
 * Builds the columns of a board / the sections of a list from already filtered + ordered rows.
 * The "no value" column comes first (Notion-like: new, unsorted work is where you look first).
 * Select-like groups follow option order, so reordering the options reorders the columns.
 */
export function buildColumns(
  rows: readonly Page[],
  prop: Property,
  options: GroupOptions,
): BoardColumn[] {
  const none: BoardColumn = emptyColumn(NO_VALUE_KEY, 'none');
  let columns: BoardColumn[];

  if (prop.type === 'select' || prop.type === 'status') {
    const groups = groupRows(rows, prop);
    columns = [];
    for (const group of groups) {
      if (group.optionId === null) {
        none.rows = group.rows;
        continue;
      }
      const option = (prop.options ?? []).find((o) => o.id === group.optionId);
      columns.push({
        ...emptyColumn(group.optionId, 'option'),
        optionId: group.optionId,
        name: option?.name ?? group.label,
        color: option?.color ?? 'gray',
        rows: group.rows,
      });
    }
  } else if (prop.type === 'checkbox') {
    const unchecked = emptyColumn(UNCHECKED_KEY, 'checkbox');
    const checked = emptyColumn(CHECKED_KEY, 'checkbox');
    for (const row of rows) (getCellValue(row, prop) === true ? checked : unchecked).rows.push(row);
    columns = [unchecked, checked];
  } else {
    // date: only buckets that have rows exist (an empty bucket cannot be invented from nothing).
    const bucket = options.dateBucket ?? 'month';
    const byStart = new Map<string, BoardColumn>();
    for (const row of rows) {
      const span = toDateSpan(getCellValue(row, prop));
      if (!span) {
        none.rows.push(row);
        continue;
      }
      const start = bucketStartOf(span.start, bucket, options.calendar, options.weekStart);
      let column = byStart.get(start);
      if (!column) {
        column = { ...emptyColumn(start, 'date'), bucketStart: start };
        byStart.set(start, column);
      }
      column.rows.push(row);
    }
    columns = [...byStart.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  if (options.hideEmptyGroups) columns = columns.filter((c) => c.rows.length > 0);
  const showNone =
    options.hideNoValue === true ? false : options.hideNoValue === false || none.rows.length > 0;
  return showNone ? [none, ...columns] : columns;
}

function emptyColumn(key: string, kind: ColumnKind): BoardColumn {
  return { key, kind, optionId: null, name: null, color: null, bucketStart: null, rows: [] };
}

/** Which column a row currently sits in (the "no value" column when its value matches none). */
export function columnKeyOf(
  row: Page,
  prop: Property,
  options: Pick<GroupOptions, 'dateBucket' | 'calendar' | 'weekStart'>,
): string {
  const value = getCellValue(row, prop);
  if (prop.type === 'select' || prop.type === 'status') {
    return typeof value === 'string' && (prop.options ?? []).some((o) => o.id === value)
      ? value
      : NO_VALUE_KEY;
  }
  if (prop.type === 'checkbox') return value === true ? CHECKED_KEY : UNCHECKED_KEY;
  const span = toDateSpan(value);
  return span
    ? bucketStartOf(span.start, options.dateBucket ?? 'month', options.calendar, options.weekStart)
    : NO_VALUE_KEY;
}

/**
 * The property value a card gets when it is dropped into `column`. A date keeps its time of day
 * and its length: dropping a range into another bucket shifts both ends by the same number of days.
 */
export function valueForColumn(
  prop: Property,
  column: Pick<BoardColumn, 'key' | 'kind' | 'optionId' | 'bucketStart'>,
  current: PropValue,
): PropValue {
  if (column.kind === 'none') return prop.type === 'checkbox' ? false : null;
  if (prop.type === 'checkbox') return column.key === CHECKED_KEY;
  if (prop.type === 'select' || prop.type === 'status') return column.optionId;
  const target = column.bucketStart;
  if (target === null) return null;
  const span = toDateSpan(current);
  if (!span) return target;
  const delta = dayDiff(span.start.slice(0, 10), target);
  // A card that is already inside the bucket keeps its exact date.
  const keepsDay = delta === 0;
  const time = span.start.length > 10 ? span.start.slice(10) : '';
  const start = keepsDay ? span.start : `${target}${time}`;
  if (!span.end) return start;
  const endTime = span.end.length > 10 ? span.end.slice(10) : '';
  return { start, end: `${addDaysIso(span.end.slice(0, 10), keepsDay ? 0 : delta)}${endTime}` };
}

// ------------------------------------------------------------------ move / add planners

export interface MoveCardArgs {
  meta: DatabaseMeta;
  view: View;
  prop: Property;
  group: Pick<GroupOptions, 'dateBucket' | 'calendar' | 'weekStart'>;
  getRow: (id: ID) => Page | undefined;
  rowId: ID;
  target: Pick<BoardColumn, 'key' | 'kind' | 'optionId' | 'bucketStart'>;
  /** Final ids of the target column, top to bottom, *including* the moved card. */
  targetIds: readonly ID[];
  now: number;
}

/**
 * Plans a card drop: sets the grouping value when the column changed and (unless the view is
 * sorted) writes the card's `viewOrder` key between its new neighbours. Everything lands on one
 * record, i.e. one IndexedDB write and one undo step. If the neighbours' keys leave no room
 * (equal or inverted, possible when two key sequences were mixed) the column is re-keyed once.
 */
export function planMoveCard(args: MoveCardArgs): Change {
  const { meta, view, prop, group, getRow, rowId, target, targetIds, now } = args;
  const row = getRow(rowId);
  if (!row) return NO_CHANGE;

  let working = row;
  const changedColumn = columnKeyOf(row, prop, group) !== target.key;
  if (changedColumn) {
    const value = valueForColumn(prop, target, getCellValue(row, prop));
    const edit = planSetCells(meta, getRow, [{ rowId, propId: prop.id, value }], now);
    working = edit.upsert[0] ?? row;
  }

  const upsert =
    view.sorts.length === 0
      ? placeInViewOrder(working, view.id, targetIds, getRow, now)
      : new Map<ID, Page>();
  const placed = upsert.get(rowId);
  if (placed) working = placed;
  if (working !== row) upsert.set(rowId, working);
  return upsert.size === 0 ? NO_CHANGE : { upsert: [...upsert.values()], remove: [] };
}

/**
 * Writes `working`'s view key so it sorts between its neighbours in `ids` (the final order of its
 * group, including itself). When the neighbours leave no room, the whole group is re-keyed.
 * Returns the records to write, keyed by id ("working" is always among them when it changed).
 */
function placeInViewOrder(
  working: Page,
  viewId: ID,
  ids: readonly ID[],
  getRow: (id: ID) => Page | undefined,
  now: number,
): Map<ID, Page> {
  const out = new Map<ID, Page>();
  const at = ids.indexOf(working.id);
  const prev = at > 0 ? getRow(ids[at - 1] ?? '') : undefined;
  const next = at >= 0 ? getRow(ids[at + 1] ?? '') : undefined;
  const key = keyBetween(
    prev ? orderKeyOf(prev, viewId) : null,
    next ? orderKeyOf(next, viewId) : null,
  );
  if (key !== null) {
    if (at >= 0 && (working.viewOrder?.[viewId] !== key || getRow(working.id) !== working)) {
      out.set(working.id, withViewKey(working, viewId, key, now));
    }
    return out;
  }
  const keys = generateNKeysBetween(null, null, ids.length);
  ids.forEach((id, i) => {
    const page = id === working.id ? working : getRow(id);
    const k = keys[i];
    if (page && k !== undefined) out.set(id, withViewKey(page, viewId, k, now));
  });
  return out;
}

/** Reorders a row inside an ungrouped list (no value changes), writing one record. */
export function planReorderRow(args: {
  view: View;
  getRow: (id: ID) => Page | undefined;
  rowId: ID;
  ids: readonly ID[];
  now: number;
}): Change {
  const { view, getRow, rowId, ids, now } = args;
  const row = getRow(rowId);
  if (!row || view.sorts.length > 0) return NO_CHANGE;
  const upsert = placeInViewOrder(row, view.id, ids, getRow, now);
  return upsert.size === 0 ? NO_CHANGE : { upsert: [...upsert.values()], remove: [] };
}

function keyBetween(lower: string | null, upper: string | null): string | null {
  if (lower !== null && upper !== null && lower >= upper) return null;
  try {
    return generateKeyBetween(lower, upper);
  } catch {
    return null; // an invalid stored key: fall back to re-keying the column
  }
}

function withViewKey(page: Page, viewId: ID, key: string, now: number): Page {
  return { ...page, viewOrder: { ...page.viewOrder, [viewId]: key }, updatedAt: now };
}

export interface NewCardInit {
  title: string;
  /** Rows currently in the target column, in view order (to append after the last one). */
  columnRows: readonly Page[];
  now: number;
  makeId: () => ID;
}

/**
 * A new row for a quick-add: the grouping value of its column and a `viewOrder` key after the
 * last card of that column. Its database-wide `order` goes last (like any new row).
 */
export function planAddCard(
  meta: DatabaseMeta,
  view: View,
  prop: Property,
  column: Pick<BoardColumn, 'key' | 'kind' | 'optionId' | 'bucketStart'>,
  liveRows: readonly Page[],
  init: NewCardInit,
): Change {
  const lastOrder = liveRows[liveRows.length - 1]?.order ?? null;
  const [order] = generateNKeysBetween(lastOrder, null, 1);
  const value = valueForColumn(prop, column, null);
  const props: Record<ID, PropValue> = {};
  if (value !== null) props[prop.id] = value;
  const last = init.columnRows[init.columnRows.length - 1];
  const viewKey = keyBetween(last ? orderKeyOf(last, view.id) : null, null);
  const row: Page = {
    id: init.makeId(),
    parentId: meta.pageId,
    kind: 'page',
    title: init.title,
    icon: null,
    cover: null,
    order: order ?? '',
    content: null,
    props,
    isFavorite: false,
    archivedAt: null,
    createdAt: init.now,
    updatedAt: init.now,
  };
  if (viewKey !== null && view.sorts.length === 0) row.viewOrder = { [view.id]: viewKey };
  return { upsert: [row], remove: [] };
}

/** Drops one view's keys from every row (view deleted). Only rows that carry the key are written. */
export function planPruneViewOrder(rows: readonly Page[], viewId: ID, now: number): Change {
  const upsert: Page[] = [];
  for (const row of rows) {
    if (row.viewOrder?.[viewId] === undefined) continue;
    const rest = Object.fromEntries(Object.entries(row.viewOrder).filter(([id]) => id !== viewId));
    const next: Page = { ...row, updatedAt: now };
    if (Object.keys(rest).length > 0) next.viewOrder = rest;
    else delete next.viewOrder;
    upsert.push(next);
  }
  return { upsert, remove: [] };
}

/** Copies one view's keys to another (duplicate view keeps the hand-made arrangement). */
export function planCopyViewOrder(
  rows: readonly Page[],
  fromViewId: ID,
  toViewId: ID,
  now: number,
): Change {
  const upsert: Page[] = [];
  for (const row of rows) {
    const key = row.viewOrder?.[fromViewId];
    if (key !== undefined) upsert.push(withViewKey(row, toViewId, key, now));
  }
  return { upsert, remove: [] };
}

// ------------------------------------------------------------------ option (column) planners

/** Moves option `id` to `toIndex` (clamped); returns the same array when nothing changes. */
export function moveOption(
  options: readonly SelectOption[],
  id: ID,
  toIndex: number,
): SelectOption[] {
  const from = options.findIndex((o) => o.id === id);
  if (from < 0) return options.slice();
  const next = options.slice();
  const [item] = next.splice(from, 1);
  if (!item) return options.slice();
  next.splice(Math.max(0, Math.min(next.length, toIndex)), 0, item);
  return next;
}

/** Reorders the property's options to match `orderedIds` (unknown ids ignored, missing ones kept at the end). */
export function planReorderOptions(
  meta: DatabaseMeta,
  propId: ID,
  orderedIds: readonly ID[],
  now: number,
): Change {
  const prop = meta.properties.find((p) => p.id === propId);
  if (!prop?.options) return NO_CHANGE;
  const byId = new Map(prop.options.map((o) => [o.id, o]));
  const next: SelectOption[] = [];
  for (const id of orderedIds) {
    const option = byId.get(id);
    if (option) {
      next.push(option);
      byId.delete(id);
    }
  }
  next.push(...byId.values());
  if (next.every((o, i) => o.id === prop.options?.[i]?.id)) return NO_CHANGE;
  return planSetOptions(meta, [], propId, next, now);
}

export function planAddOption(
  meta: DatabaseMeta,
  propId: ID,
  name: string,
  makeId: () => ID,
  now: number,
): { change: Change; option: SelectOption | null } {
  const prop = meta.properties.find((p) => p.id === propId);
  const trimmed = name.trim();
  if (!prop?.options || trimmed === '') return { change: NO_CHANGE, option: null };
  const option: SelectOption = {
    id: makeId(),
    name: trimmed,
    color: nextOptionColor(prop.options),
  };
  return { change: planSetOptions(meta, [], propId, [...prop.options, option], now), option };
}

export function planUpdateOption(
  meta: DatabaseMeta,
  propId: ID,
  optionId: ID,
  patch: Partial<Pick<SelectOption, 'name' | 'color'>>,
  now: number,
): Change {
  const prop = meta.properties.find((p) => p.id === propId);
  if (!prop?.options) return NO_CHANGE;
  const name = patch.name?.trim();
  if (patch.name !== undefined && name === '') return NO_CHANGE;
  const options = prop.options.map((o) =>
    o.id === optionId ? { ...o, ...patch, ...(name !== undefined ? { name } : {}) } : o,
  );
  return planSetOptions(meta, [], propId, options, now);
}

// ------------------------------------------------------------------ keyboard model

/** Card ids per column key, in display order. The live model while a card is being dragged. */
export type BoardItems = Record<string, ID[]>;

export interface Slot {
  columnKey: string;
  index: number;
}

export function locate(items: BoardItems, id: ID): Slot | null {
  for (const [columnKey, ids] of Object.entries(items)) {
    const index = ids.indexOf(id);
    if (index >= 0) return { columnKey, index };
  }
  return null;
}

/** Returns new items with `id` placed at `index` of `columnKey` (clamped). Input is not mutated. */
export function placeCard(items: BoardItems, id: ID, columnKey: string, index: number): BoardItems {
  const next: BoardItems = {};
  for (const [key, ids] of Object.entries(items)) next[key] = ids.filter((x) => x !== id);
  const target = next[columnKey] ?? [];
  target.splice(Math.max(0, Math.min(target.length, index)), 0, id);
  next[columnKey] = target;
  return next;
}

export type CardStep = 'up' | 'down' | 'prevColumn' | 'nextColumn';

/**
 * One keyboard step for a lifted card. `columnOrder` lists the columns that can receive cards in
 * *visual* start-to-end order (the caller mirrors it for RTL and drops collapsed columns), so
 * "next column" always means "one column further along the reading direction".
 * Moving sideways keeps the card's index (clamped), which feels like moving a physical card.
 */
export function stepCard(
  items: BoardItems,
  columnOrder: readonly string[],
  id: ID,
  step: CardStep,
): (Slot & { items: BoardItems }) | null {
  const from = locate(items, id);
  if (!from) return null;
  let columnKey = from.columnKey;
  let index = from.index;
  if (step === 'up') index -= 1;
  else if (step === 'down') index += 1;
  else {
    const at = columnOrder.indexOf(from.columnKey);
    const next = columnOrder[at + (step === 'nextColumn' ? 1 : -1)];
    if (at < 0 || next === undefined) return null;
    columnKey = next;
  }
  const length = (items[columnKey] ?? []).filter((x) => x !== id).length;
  if (index < 0 || index > length) return null;
  if (columnKey === from.columnKey && index === from.index) return null;
  const placed = placeCard(items, id, columnKey, index);
  const slot = locate(placed, id);
  return slot ? { ...slot, items: placed } : null;
}

/** Roving focus target for plain arrow keys (no card lifted): same shape as `stepCard`, without moving anything. */
export function neighbourCard(
  items: BoardItems,
  columnOrder: readonly string[],
  id: ID,
  step: CardStep,
): ID | null {
  const from = locate(items, id);
  if (!from) return null;
  if (step === 'up' || step === 'down') {
    return items[from.columnKey]?.[from.index + (step === 'up' ? -1 : 1)] ?? null;
  }
  const direction = step === 'nextColumn' ? 1 : -1;
  for (
    let at = columnOrder.indexOf(from.columnKey) + direction;
    at >= 0 && at < columnOrder.length;
    at += direction
  ) {
    const ids = items[columnOrder[at] ?? ''] ?? [];
    if (ids.length > 0) return ids[Math.min(from.index, ids.length - 1)] ?? null;
  }
  return null;
}

/**
 * Alt+Up/Down in a list: moves a row one place, and past the edge of a group into the neighbouring
 * group (end of the previous / start of the next). `groupOrder` lists the groups top to bottom.
 */
export function stepAcross(
  items: BoardItems,
  groupOrder: readonly string[],
  id: ID,
  direction: 'up' | 'down',
): (Slot & { items: BoardItems }) | null {
  const from = locate(items, id);
  if (!from) return null;
  const inside = stepCard(items, groupOrder, id, direction);
  if (inside) return inside;
  const at = groupOrder.indexOf(from.columnKey);
  const neighbour = groupOrder[at + (direction === 'up' ? -1 : 1)];
  if (at < 0 || neighbour === undefined) return null;
  const index = direction === 'up' ? (items[neighbour] ?? []).length : 0;
  const placed = placeCard(items, id, neighbour, index);
  const slot = locate(placed, id);
  return slot ? { ...slot, items: placed } : null;
}
