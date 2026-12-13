import type { Property } from '../model/database';
import type { Page, PropValue } from '../model/types';

/**
 * Reads the value a property has on a row. Title and the two timestamp types are not stored in
 * `props`: they come from the page record itself (title / createdAt / updatedAt), so renaming a
 * row page and editing its title cell are the same operation.
 */
export function getCellValue(page: Page, prop: Property): PropValue {
  switch (prop.type) {
    case 'title':
      return page.title;
    case 'createdTime':
      return page.createdAt;
    case 'updatedTime':
      return page.updatedAt;
    default:
      return page.props[prop.id] ?? null;
  }
}

export function isEmptyValue(value: PropValue): boolean {
  if (value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  // A checkbox is never "empty" (unchecked is a legitimate value) except in calcs; see calc.ts.
  return false;
}

/** `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` (local wall-clock time, no zone: a date is a calendar fact). */
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value
    .slice(0, 10)
    .split('-')
    .map((part) => Number(part));
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** Local-time ISO string for a timestamp. */
export function timestampToIso(ts: number, withTime: boolean): string {
  const d = new Date(ts);
  const day = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}

export interface DateSpan {
  start: string;
  end: string | null;
}

/** Normalises a date cell (string, range object, or timestamp for created/updated) to a span. */
export function toDateSpan(value: PropValue): DateSpan | null {
  if (typeof value === 'number') return { start: timestampToIso(value, true), end: null };
  if (typeof value === 'string') return value === '' ? null : { start: value, end: null };
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return { start: value.start, end: value.end ?? null };
  }
  return null;
}

/** Day part (`YYYY-MM-DD`) of an ISO date string. */
export function dayOf(iso: string): string {
  return iso.slice(0, 10);
}
