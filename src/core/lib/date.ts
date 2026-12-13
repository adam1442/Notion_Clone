import type { CalendarKind, DigitsKind, Language } from '../model/types';

export interface DateFormatOptions {
  language: Language;
  calendar: CalendarKind;
  digits: DigitsKind;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Replaces ASCII digits with Persian ones; leaves every other character untouched. */
export function toPersianDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => PERSIAN_DIGITS.charAt(Number(d)));
}

export function formatDigits(text: string, digits: DigitsKind): string {
  return digits === 'fa' ? toPersianDigits(text) : text;
}

export function formatNumber(value: number, digits: DigitsKind): string {
  return formatDigits(String(value), digits);
}

/**
 * Locale tag for Intl. The Jalali calendar is Intl's `persian` calendar; numbering is chosen
 * explicitly (`arabext` = Persian digits) so the digits setting is independent of the language.
 */
export function intlLocale({ language, calendar, digits }: DateFormatOptions): string {
  const base = language === 'fa' ? 'fa-IR' : 'en-US';
  const ca = calendar === 'jalali' ? 'persian' : 'gregory';
  const nu = digits === 'fa' ? 'arabext' : 'latn';
  return `${base}-u-ca-${ca}-nu-${nu}`;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, style: 'date' | 'datetime'): Intl.DateTimeFormat {
  const key = `${locale}|${style}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(
      locale,
      style === 'date'
        ? { year: 'numeric', month: 'long', day: 'numeric' }
        : { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' },
    );
    formatterCache.set(key, cached);
  }
  return cached;
}

export function formatDate(timestamp: number, options: DateFormatOptions): string {
  return formatter(intlLocale(options), 'date').format(new Date(timestamp));
}

export function formatDateTime(timestamp: number, options: DateFormatOptions): string {
  return formatter(intlLocale(options), 'datetime').format(new Date(timestamp));
}

/**
 * Formats a stored ISO date (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`, local wall-clock) in the user's
 * calendar and numerals. The date is built from its parts in local time, so it never shifts a day
 * because of the time zone (a calendar date is not an instant).
 */
export function formatIsoDate(iso: string, options: DateFormatOptions): string {
  const [day = '', time] = iso.split('T');
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  const [h = 0, min = 0] = time ? time.split(':').map(Number) : [];
  return formatter(intlLocale(options), time ? 'datetime' : 'date').format(
    new Date(y, m - 1, d, h, min),
  );
}
