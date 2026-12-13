import {
  hasOptions,
  type DatabaseMeta,
  type Property,
  type PropType,
  type SelectOption,
  type TonalColor,
  type View,
} from '../model/database';
import { TONES } from '../editor/tones';
import type { ID } from '../model/types';

export const MIN_COLUMN_WIDTH = 80;
export const MAX_COLUMN_WIDTH = 640;
export const DEFAULT_COLUMN_WIDTH = 180;
export const TITLE_COLUMN_WIDTH = 280;

/** Already-translated strings used when a database is created (names are data, not UI chrome). */
export interface DefaultNames {
  title: string;
  tags: string;
  date: string;
  status: string;
  notStarted: string;
  inProgress: string;
  done: string;
  view: string;
}

export function clampWidth(width: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(width)));
}

/** Cycles through the tonal palette so freshly created options are visually distinct. */
export function nextOptionColor(options: readonly SelectOption[]): TonalColor {
  const palette = TONES;
  return palette[options.length % palette.length] ?? 'gray';
}

export function defaultStatusOptions(names: DefaultNames, makeId: () => ID): SelectOption[] {
  return [
    { id: makeId(), name: names.notStarted, color: 'gray' },
    { id: makeId(), name: names.inProgress, color: 'blue' },
    { id: makeId(), name: names.done, color: 'green' },
  ];
}

export function newProperty(type: PropType, name: string, makeId: () => ID): Property {
  const prop: Property = { id: makeId(), name, type };
  if (hasOptions(type)) prop.options = [];
  if (type === 'number') prop.numberFormat = 'plain';
  if (type === 'formula') prop.formula = { expression: '' };
  return prop;
}

/** The icon family of a status option follows its position: first = to do, last = done. */
export type StatusStage = 'todo' | 'doing' | 'done';

export function statusStage(index: number, count: number): StatusStage {
  if (index <= 0) return 'todo';
  if (index >= count - 1) return 'done';
  return 'doing';
}

export function newTableView(id: ID, name: string, properties: readonly Property[]): View {
  const ids = properties.map((p) => p.id);
  return {
    id,
    name,
    type: 'table',
    filter: { mode: 'and', items: [] },
    sorts: [],
    groupBy: null,
    visibleProps: ids,
    propOrder: ids,
    wrapCells: false,
  };
}

/** A board grouped by `groupBy` (null = the user still has to pick one). Cards show up to three other properties. */
export function newBoardView(
  id: ID,
  name: string,
  properties: readonly Property[],
  groupBy: ID | null,
): View {
  const base = newTableView(id, name, properties);
  const cardProps = properties
    .filter((p) => p.type !== 'title' && p.id !== groupBy)
    .slice(0, 3)
    .map((p) => p.id);
  return {
    ...base,
    type: 'board',
    groupBy,
    boardConfig: { cardProps, hideEmptyGroups: false, cardSize: 'M', showCover: false },
  };
}

/** A list: ungrouped, showing up to three visible properties at the end of each row. */
export function newListView(id: ID, name: string, properties: readonly Property[]): View {
  return { ...newTableView(id, name, properties), type: 'list', listConfig: { maxProps: 3 } };
}

/** Title + Tags (multiSelect) + Date + Status, and one table view named "Table". */
export function createDefaultMeta(pageId: ID, names: DefaultNames, makeId: () => ID): DatabaseMeta {
  const title: Property = {
    id: makeId(),
    name: names.title,
    type: 'title',
    width: TITLE_COLUMN_WIDTH,
  };
  const tags: Property = { id: makeId(), name: names.tags, type: 'multiSelect', options: [] };
  const date: Property = { id: makeId(), name: names.date, type: 'date' };
  const status: Property = {
    id: makeId(),
    name: names.status,
    type: 'status',
    options: defaultStatusOptions(names, makeId),
  };
  const properties = [title, tags, date, status];
  return { pageId, properties, views: [newTableView(makeId(), names.view, properties)] };
}

/** Title column first, then the view's order, restricted to visible properties. Never empty of title. */
export function viewColumns(meta: DatabaseMeta, view: View): Property[] {
  const byId = new Map(meta.properties.map((p) => [p.id, p]));
  const title = meta.properties.find((p) => p.type === 'title');
  const visible = new Set(view.visibleProps);
  const seen = new Set<ID>();
  const out: Property[] = [];
  if (title) {
    out.push(title);
    seen.add(title.id);
  }
  // Properties missing from `propOrder` (added by another code path) are appended, never lost.
  const order = [...view.propOrder, ...meta.properties.map((p) => p.id)];
  for (const id of order) {
    const prop = byId.get(id);
    if (!prop || seen.has(id) || !visible.has(id)) continue;
    seen.add(id);
    out.push(prop);
  }
  return out;
}
