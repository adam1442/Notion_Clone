import type { Tone } from '../editor/tones';
import type { ID, PropValue } from './types';

/**
 * Database vocabulary (phase 3). Pure types + tiny constants; no behaviour.
 *
 * A database is a `Page` with `kind: 'database'`; its rows are ordinary `Page` records whose
 * `parentId` is the database page id and whose `props` map property id -> value. The column and
 * view definitions live in a separate `DatabaseMeta` record (Dexie table `databases`), so row
 * pages stay small and a schema change never rewrites the row table.
 * See docs/DATA_MODEL.md ("Databases") for the reasoning.
 */

/** Option/tag colours are the editor's tonal palette, so contrast is already AA-tested (tones.css). */
export type TonalColor = Tone;

export const PROP_TYPES = [
  'title',
  'text',
  'number',
  'select',
  'multiSelect',
  'status',
  'date',
  'checkbox',
  'url',
  'createdTime',
  'updatedTime',
  // Phase 6A: derived / linked properties.
  'relation',
  'rollup',
  'formula',
] as const;
export type PropType = (typeof PROP_TYPES)[number];

export interface SelectOption {
  id: ID;
  name: string;
  color: TonalColor;
}

export type NumberFormat = 'plain' | 'percent' | 'currency';

/** How a rollup folds the values of the related rows' target property. */
export const ROLLUP_AGGS = [
  'count',
  'countValues',
  'unique',
  'sum',
  'avg',
  'min',
  'max',
  'median',
  'earliest',
  'latest',
  'percentChecked',
  'showOriginal',
] as const;
export type RollupAgg = (typeof ROLLUP_AGGS)[number];

/** Relation property: values are arrays of row ids of `targetDatabaseId` (stored in `Page.props`). */
export interface RelationConfig {
  targetDatabaseId: ID;
  /** Property on the target database that mirrors this one (two-way relation), or null (one-way). */
  reversePropId: ID | null;
}

export interface RollupConfig {
  /** A relation property of the SAME database. */
  relationPropId: ID;
  /** Any property of the relation's target database. */
  targetPropId: ID;
  agg: RollupAgg;
}

export interface FormulaConfig {
  /** Source text of the expression (see core/formula). */
  expression: string;
}

export interface Property {
  id: ID;
  name: string;
  type: PropType;
  relation?: RelationConfig;
  rollup?: RollupConfig;
  formula?: FormulaConfig;
  /**
   * RUNTIME ONLY, never persisted: the type a formula/rollup column resolves to (set by
   * core/computed when it builds the effective column list). Cells and the query engine read it.
   */
  derivedType?: PropType;
  /** select / multiSelect / status. Array order is the display and sort order. */
  options?: SelectOption[];
  numberFormat?: NumberFormat;
  dateIncludeTime?: boolean;
  /**
   * Date properties (phase 6B): remind this many minutes before the date/time (0 = at the time).
   * Absent = no reminder. Rows whose status is "done" (last status option) never remind.
   */
  reminderMinutes?: number;
  /** Column width in px (table view). */
  width?: number;
}

export type FilterOp =
  | 'contains'
  | 'notContains'
  | 'is'
  | 'isNot'
  | 'startsWith'
  | 'endsWith'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'before'
  | 'after'
  | 'onOrBefore'
  | 'onOrAfter';

/** The set of operators depends on the property type: see `filterOpsFor` in core/query/filter.ts. */
export interface Filter {
  propId: ID;
  op: FilterOp;
  value?: PropValue;
}

/** Nested at most two levels deep (root group + one level of sub-groups). */
export interface FilterGroup {
  mode: 'and' | 'or';
  items: (Filter | FilterGroup)[];
}

export interface Sort {
  propId: ID;
  dir: 'asc' | 'desc';
}

export type ViewType = 'table' | 'board' | 'list' | 'calendar' | 'gallery' | 'timeline';

/** Footer calculation chosen per column (table view). */
export type CalcKind =
  | 'none'
  | 'count'
  | 'countEmpty'
  | 'countFilled'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'percentChecked';

export type CardSize = 'S' | 'M' | 'L';

/** How a date property is cut into groups (board columns / list sections). */
export type DateBucket = 'day' | 'week' | 'month';

/** Grouping options shared by the board and list views. All optional so phase-3 data stays valid. */
export interface GroupConfig {
  dateBucket?: DateBucket;
  /** Hide the "no value" group even when it has items. Undefined = hidden only while empty. */
  hideNoValue?: boolean;
  /** Keys of collapsed groups (`BoardColumn.key`). */
  collapsed?: string[];
}

export interface BoardConfig extends GroupConfig {
  /** Properties shown on cards, in order (the title is always shown). */
  cardProps: ID[];
  hideEmptyGroups: boolean;
  cardSize?: CardSize;
  /** Show the first image of the row page on the card. */
  showCover?: boolean;
}

export interface ListConfig extends GroupConfig {
  /** Max inline properties at the row end (from the view's visible properties). */
  maxProps: number;
}

export type CalendarMode = 'month' | 'week';
export type TimelineZoom = 'day' | 'week' | 'month' | 'quarter';

export interface CalendarConfig {
  /** Date property that places an item on the calendar; null = first date property. */
  dateProp: ID | null;
  mode: CalendarMode;
  cardProps?: ID[];
}

export interface GalleryConfig {
  cardSize: CardSize;
  cardProps: ID[];
  showCover: boolean;
}

export interface TimelineConfig {
  dateProp: ID | null;
  zoom: TimelineZoom;
}

/** A prefilled row: property values + (optional) TipTap body. */
export interface RowTemplate {
  id: ID;
  name: string;
  title: string;
  props: Record<ID, PropValue>;
  content: unknown | null;
}

export interface View {
  id: ID;
  name: string;
  type: ViewType;
  filter: FilterGroup;
  sorts: Sort[];
  groupBy: ID | null;
  visibleProps: ID[];
  propOrder: ID[];
  wrapCells: boolean;
  boardConfig?: BoardConfig;
  listConfig?: ListConfig;
  calendarConfig?: CalendarConfig;
  galleryConfig?: GalleryConfig;
  timelineConfig?: TimelineConfig;
  /** Template used by the primary "New" button of this view (phase 6A). */
  defaultTemplateId?: ID | null;
  /** Footer calculation per property id (table view). Additive to the phase-3 brief. */
  calcs?: Record<ID, CalcKind>;
}

export interface DatabaseMeta {
  /** Primary key: the id of the `Page` (kind 'database') this meta describes. */
  pageId: ID;
  properties: Property[];
  views: View[];
  /** Row templates of this database (phase 6A, additive). */
  templates?: RowTemplate[];
}

/** Property types a board/list can be grouped by (multi-select is excluded: a card would exist in several groups). */
export function canGroupBy(type: PropType): boolean {
  return type === 'select' || type === 'status' || type === 'checkbox' || type === 'date';
}

export function isFilterGroup(item: Filter | FilterGroup): item is FilterGroup {
  return 'items' in item;
}

export const EMPTY_FILTER: FilterGroup = Object.freeze({ mode: 'and', items: [] }) as FilterGroup;

/** Properties that cannot be written by the user (derived from page timestamps). */
export function isReadOnlyType(type: PropType): boolean {
  return (
    type === 'createdTime' || type === 'updatedTime' || type === 'rollup' || type === 'formula'
  );
}

/** Properties whose value is computed (never stored in `Page.props`). */
export function isComputedType(type: PropType): boolean {
  return type === 'rollup' || type === 'formula';
}

/** The type the query engine and cells should treat a property as. */
export function effectiveType(prop: Property): PropType {
  return prop.derivedType ?? prop.type;
}

export function hasOptions(type: PropType): boolean {
  return type === 'select' || type === 'multiSelect' || type === 'status';
}
