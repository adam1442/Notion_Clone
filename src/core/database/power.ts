import type {
  DatabaseMeta,
  Property,
  RowTemplate,
  TimelineZoom,
  View,
} from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { addDaysIso } from '../lib/calendar';
import { dayOf, getCellValue, toDateSpan } from '../query/values';
import { newTableView } from './defaults';
import type { Change, NewRowInit } from './ops';
import { NO_CHANGE } from './ops';

/** Pure helpers of phase 6A views (calendar, gallery, timeline) and row templates. */

// ------------------------------------------------------------------ view factories

export function firstDateProp(properties: readonly Property[]): Property | undefined {
  return properties.find((p) => p.type === 'date');
}

export function newCalendarView(id: ID, name: string, properties: readonly Property[]): View {
  return {
    ...newTableView(id, name, properties),
    type: 'calendar',
    calendarConfig: { dateProp: firstDateProp(properties)?.id ?? null, mode: 'month' },
  };
}

export function newGalleryView(id: ID, name: string, properties: readonly Property[]): View {
  const cardProps = properties
    .filter((p) => p.type !== 'title')
    .slice(0, 3)
    .map((p) => p.id);
  return {
    ...newTableView(id, name, properties),
    type: 'gallery',
    galleryConfig: { cardSize: 'M', cardProps, showCover: true },
  };
}

export function newTimelineView(id: ID, name: string, properties: readonly Property[]): View {
  return {
    ...newTableView(id, name, properties),
    type: 'timeline',
    timelineConfig: { dateProp: firstDateProp(properties)?.id ?? null, zoom: 'week' },
  };
}

/** The date property a calendar/timeline uses: the configured one if it still exists. */
export function resolveDateProp(
  properties: readonly Property[],
  configured: ID | null | undefined,
): Property | undefined {
  const chosen = properties.find((p) => p.id === configured && p.type === 'date');
  return chosen ?? firstDateProp(properties);
}

// ------------------------------------------------------------------ day spans

/** Inclusive range of calendar days (`YYYY-MM-DD`). */
export interface DaySpan {
  start: string;
  end: string;
}

export function daySpanOf(row: Page, prop: Property): DaySpan | null {
  const span = toDateSpan(getCellValue(row, prop));
  if (!span) return null;
  const start = dayOf(span.start);
  const end = dayOf(span.end ?? span.start);
  return { start, end: end < start ? start : end };
}

export function dayDiff(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
}

export function shiftSpan(span: DaySpan, days: number): DaySpan {
  return { start: addDaysIso(span.start, days), end: addDaysIso(span.end, days) };
}

/** Moves one edge by `days`; the edges never cross (a span is at least one day). */
export function resizeSpan(span: DaySpan, edge: 'start' | 'end', days: number): DaySpan {
  if (edge === 'end') {
    const end = addDaysIso(span.end, days);
    return { start: span.start, end: end < span.start ? span.start : end };
  }
  const start = addDaysIso(span.start, days);
  return { start: start > span.end ? span.end : start, end: span.end };
}

/** New cell value for a span, preserving the time-of-day of the previous value when it had one. */
export function spanToValue(previous: PropValue, span: DaySpan): PropValue {
  const before = toDateSpan(previous);
  const startTime = before && before.start.length > 10 ? before.start.slice(10) : '';
  const endTime = before?.end && before.end.length > 10 ? before.end.slice(10) : startTime;
  if (span.start === span.end && !(before?.end && before.end !== before.start)) {
    return `${span.start}${startTime}`;
  }
  return { start: `${span.start}${startTime}`, end: `${span.end}${endTime}` };
}

export interface WeekSegment {
  id: ID;
  /** 0-based inclusive columns inside the week. */
  startCol: number;
  endCol: number;
  lane: number;
  /** The item started before / continues after this week (drawn open-ended). */
  before: boolean;
  after: boolean;
}

/**
 * Packs the items that touch one week into lanes (rows of bars). Longer and earlier items go first
 * so multi-day bars stay at the top, like every calendar users know.
 */
export function layoutWeek(
  weekDays: readonly string[],
  items: readonly { id: ID; span: DaySpan }[],
): WeekSegment[] {
  const first = weekDays[0];
  const last = weekDays[weekDays.length - 1];
  if (!first || !last) return [];
  const touching = items
    .filter((i) => i.span.end >= first && i.span.start <= last)
    .sort(
      (a, b) =>
        a.span.start.localeCompare(b.span.start) ||
        dayDiff(b.span.end, b.span.start) - dayDiff(a.span.end, a.span.start) ||
        a.id.localeCompare(b.id),
    );
  const laneEnds: number[] = [];
  const out: WeekSegment[] = [];
  for (const item of touching) {
    const startCol = Math.max(0, dayDiff(item.span.start, first));
    const endCol = Math.min(weekDays.length - 1, dayDiff(item.span.end, first));
    let lane = laneEnds.findIndex((end) => end < startCol);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = endCol;
    out.push({
      id: item.id,
      startCol,
      endCol,
      lane,
      before: item.span.start < first,
      after: item.span.end > last,
    });
  }
  return out;
}

// ------------------------------------------------------------------ timeline geometry

/** Pixels per day for each zoom level. */
export const ZOOM_PX_PER_DAY: Readonly<Record<TimelineZoom, number>> = {
  day: 44,
  week: 16,
  month: 5,
  quarter: 1.6,
};

export interface TimelineRange {
  start: string;
  days: number;
}

/** Range covering every span and today, padded so bars never touch the edges. */
export function timelineRange(spans: readonly DaySpan[], today: string, padDays = 14): TimelineRange {
  let min = today;
  let max = today;
  for (const s of spans) {
    if (s.start < min) min = s.start;
    if (s.end > max) max = s.end;
  }
  const start = addDaysIso(min, -padDays);
  return { start, days: dayDiff(addDaysIso(max, padDays), start) + 1 };
}

export function barGeometry(
  span: DaySpan,
  rangeStart: string,
  pxPerDay: number,
): { x: number; width: number } {
  return {
    x: dayDiff(span.start, rangeStart) * pxPerDay,
    width: (dayDiff(span.end, span.start) + 1) * pxPerDay,
  };
}

/** Horizontal virtualisation: the pixel window to render, with overscan. */
export function visibleWindow(
  scrollStart: number,
  viewport: number,
  overscan = 400,
): { from: number; to: number } {
  return { from: scrollStart - overscan, to: scrollStart + viewport + overscan };
}

// ------------------------------------------------------------------ templates

export function newTemplate(id: ID, name: string): RowTemplate {
  return { id, name, title: '', props: {}, content: null };
}

function withTemplates(meta: DatabaseMeta, templates: RowTemplate[]): Change {
  return { upsert: [], remove: [], meta: { ...meta, templates } };
}

export function planUpsertTemplate(meta: DatabaseMeta, template: RowTemplate): Change {
  const list = meta.templates ?? [];
  const exists = list.some((t) => t.id === template.id);
  return withTemplates(
    meta,
    exists ? list.map((t) => (t.id === template.id ? template : t)) : [...list, template],
  );
}

/** Removes a template; views that used it as default fall back to "empty row". */
export function planDeleteTemplate(meta: DatabaseMeta, templateId: ID): Change {
  const list = meta.templates ?? [];
  if (!list.some((t) => t.id === templateId)) return NO_CHANGE;
  return {
    upsert: [],
    remove: [],
    meta: {
      ...meta,
      templates: list.filter((t) => t.id !== templateId),
      views: meta.views.map((v) =>
        v.defaultTemplateId === templateId ? { ...v, defaultTemplateId: null } : v,
      ),
    },
  };
}

/** Values of a new row created from a template (unknown property ids are dropped). */
export function initFromTemplate(meta: DatabaseMeta, template: RowTemplate): NewRowInit {
  const known = new Set(meta.properties.map((p) => p.id));
  const props: Record<ID, PropValue> = {};
  for (const [id, value] of Object.entries(template.props)) {
    if (known.has(id)) props[id] = structuredClone(value);
  }
  return { title: template.title, props };
}

/** Template captured from an existing row (its stored values and body). */
export function templateFromRow(meta: DatabaseMeta, row: Page, id: ID, name: string): RowTemplate {
  const stored = new Set(
    meta.properties.filter((p) => p.type !== 'title' && !isDerived(p)).map((p) => p.id),
  );
  const props: Record<ID, PropValue> = {};
  for (const [pid, value] of Object.entries(row.props)) {
    if (stored.has(pid)) props[pid] = structuredClone(value);
  }
  return { id, name, title: row.title, props, content: row.content ? structuredClone(row.content) : null };
}

function isDerived(p: Property): boolean {
  return p.type === 'formula' || p.type === 'rollup' || p.type === 'createdTime' || p.type === 'updatedTime';
}
