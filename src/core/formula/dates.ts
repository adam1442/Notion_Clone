import { gregorianToJalali } from '../lib/calendar';
import type { FDate } from './types';

/** Locale tokens accepted by formatDate/year/month/day. */
export type DateLocale = 'en' | 'fa' | 'jalali' | 'gregorian';
export const DATE_LOCALES: readonly DateLocale[] = ['en', 'fa', 'jalali', 'gregorian'];
export const DATE_UNITS = ['years', 'months', 'weeks', 'days', 'hours', 'minutes'] as const;
export type DateUnit = (typeof DATE_UNITS)[number];

const DAY = 86_400_000;
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

export function parseIsoDate(iso: string): FDate | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = m[4] === undefined ? 0 : Number(m[4]);
  const mi = m[5] === undefined ? 0 : Number(m[5]);
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return { ms, time: m[4] !== undefined };
}

const p2 = (n: number): string => String(n).padStart(2, '0');

export function dateToIso(d: FDate): string {
  const x = new Date(d.ms);
  const day = `${String(x.getUTCFullYear()).padStart(4, '0')}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`;
  return d.time ? `${day}T${p2(x.getUTCHours())}:${p2(x.getUTCMinutes())}` : day;
}

/** Wall-clock `now` of the local zone, in the FDate convention. */
export function wallClock(now: Date, withTime: boolean): FDate {
  const ms = withTime
    ? Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes())
    : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return { ms, time: withTime };
}

function addMonths(ms: number, months: number): number {
  const d = new Date(ms);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes());
}

export function addToDate(d: FDate, amount: number, unit: DateUnit): FDate {
  const n = Math.trunc(amount);
  switch (unit) {
    case 'years':
      return { ms: addMonths(d.ms, n * 12), time: d.time };
    case 'months':
      return { ms: addMonths(d.ms, n), time: d.time };
    case 'weeks':
      return { ms: d.ms + n * 7 * DAY, time: d.time };
    case 'days':
      return { ms: d.ms + n * DAY, time: d.time };
    case 'hours':
      return { ms: d.ms + n * 3_600_000, time: true };
    case 'minutes':
      return { ms: d.ms + n * 60_000, time: true };
  }
}

/** `a - b` in whole units (truncated toward zero). */
export function diffDates(a: FDate, b: FDate, unit: DateUnit): number {
  switch (unit) {
    case 'years':
    case 'months': {
      const x = new Date(a.ms);
      const y = new Date(b.ms);
      let months = (x.getUTCFullYear() - y.getUTCFullYear()) * 12 + (x.getUTCMonth() - y.getUTCMonth());
      // A month only counts once the day-of-month (and time) has been reached.
      const rest = addMonths(b.ms, months);
      if (months > 0 && rest > a.ms) months -= 1;
      else if (months < 0 && rest < a.ms) months += 1;
      return unit === 'months' ? months : Math.trunc(months / 12);
    }
    case 'weeks':
      return Math.trunc((a.ms - b.ms) / (7 * DAY));
    case 'days':
      return Math.trunc((a.ms - b.ms) / DAY);
    case 'hours':
      return Math.trunc((a.ms - b.ms) / 3_600_000);
    case 'minutes':
      return Math.trunc((a.ms - b.ms) / 60_000);
  }
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(d: FDate): number {
  const w = new Date(d.ms).getUTCDay();
  return w === 0 ? 7 : w;
}

export interface CalendarFields {
  year: number;
  month: number;
  day: number;
}

export function fieldsOf(d: FDate, locale: DateLocale): CalendarFields {
  const x = new Date(d.ms);
  const g = { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() };
  return locale === 'fa' || locale === 'jalali' ? gregorianToJalali(g.year, g.month, g.day) : g;
}

const FA_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];
const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
// Index = ISO weekday - 1.
const FA_DAYS = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه'];
const EN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const toFa = (s: string): string => s.replace(/\d/g, (d) => PERSIAN_DIGITS.charAt(Number(d)));

/**
 * Pattern tokens: YYYY YY MMMM MMM MM M DD D dddd ddd HH H mm ss; `[text]` is literal.
 * `fa` = Jalali calendar + Persian names and digits; `jalali` = Jalali with Latin digits;
 * `en` = Gregorian with English names; `gregorian` = Gregorian numeric (English names).
 */
export function formatFormulaDate(d: FDate, pattern: string, locale: DateLocale): string {
  const f = fieldsOf(d, locale);
  const x = new Date(d.ms);
  const persianNames = locale === 'fa' || locale === 'jalali';
  const months = persianNames ? FA_MONTHS : EN_MONTHS;
  const days = persianNames ? FA_DAYS : EN_DAYS;
  const wd = isoWeekday(d) - 1;
  const monthName = months[f.month - 1] ?? '';
  const dayName = days[wd] ?? '';
  const out = pattern.replace(
    /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|mm|ss/g,
    (token: string, literal: string | undefined) => {
      if (literal !== undefined) return literal;
      switch (token) {
        case 'YYYY':
          return String(f.year).padStart(4, '0');
        case 'YY':
          return String(f.year % 100).padStart(2, '0');
        case 'MMMM':
          return monthName;
        case 'MMM':
          return persianNames ? monthName : monthName.slice(0, 3);
        case 'MM':
          return p2(f.month);
        case 'M':
          return String(f.month);
        case 'DD':
          return p2(f.day);
        case 'D':
          return String(f.day);
        case 'dddd':
          return dayName;
        case 'ddd':
          return persianNames ? dayName : dayName.slice(0, 3);
        case 'HH':
          return p2(x.getUTCHours());
        case 'H':
          return String(x.getUTCHours());
        case 'mm':
          return p2(x.getUTCMinutes());
        default:
          return '00';
      }
    },
  );
  return locale === 'fa' ? toFa(out) : out;
}

export function defaultPattern(d: FDate): string {
  return d.time ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD';
}
