import { addDaysIso, fromIso, jalaliToGregorian, toIso, todayIso } from '../lib/calendar';

/**
 * Date mentions (`@today`, `@tomorrow`, `@date`): resolution and parsing of the text a user types,
 * calendar-independent. A mention stores a Gregorian ISO date (`YYYY-MM-DD`) so it sorts, filters and
 * round-trips; the Jalali/Gregorian choice only affects how it is *displayed*.
 */
export type DateKeywordId = 'today' | 'tomorrow' | 'yesterday' | 'nextWeek';

export interface DateKeyword {
  id: DateKeywordId;
  offsetDays: number;
  /** Lower-case English and Persian words that resolve to this keyword. */
  aliases: readonly string[];
}

export const DATE_KEYWORDS: readonly DateKeyword[] = [
  { id: 'today', offsetDays: 0, aliases: ['today', 'امروز'] },
  { id: 'tomorrow', offsetDays: 1, aliases: ['tomorrow', 'فردا'] },
  { id: 'yesterday', offsetDays: -1, aliases: ['yesterday', 'دیروز'] },
  { id: 'nextWeek', offsetDays: 7, aliases: ['next week', 'nextweek', 'هفته بعد'] },
];

export function toLatinDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function isValidIso(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function resolveKeyword(id: DateKeywordId, now: Date = new Date()): string {
  const keyword = DATE_KEYWORDS.find((k) => k.id === id);
  return addDaysIso(todayIso(now), keyword?.offsetDays ?? 0);
}

/**
 * Accepts: keywords (en/fa), `YYYY-MM-DD`, Jalali `YYYY/MM/DD` (year < 1700), and relative `+3d` / `-2d` /
 * `+2w`. Persian digits are normalised first. Returns a Gregorian ISO date or null.
 */
export function parseDateInput(input: string, now: Date = new Date()): string | null {
  const text = toLatinDigits(input).trim().toLowerCase();
  if (text === '') return null;
  const keyword = DATE_KEYWORDS.find((k) => k.aliases.includes(text));
  if (keyword) return resolveKeyword(keyword.id, now);

  const relative = /^([+-])(\d{1,4})([dw])$/.exec(text);
  if (relative) {
    const amount = Number(relative[2]) * (relative[3] === 'w' ? 7 : 1);
    return addDaysIso(todayIso(now), relative[1] === '-' ? -amount : amount);
  }

  const parts = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
  if (parts) {
    const [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
    if (y < 1700) {
      if (m < 1 || m > 12 || d < 1 || d > 31) return null;
      const iso = toIso(jalaliToGregorian(y, m, d));
      return isValidIso(iso) ? iso : null;
    }
    const iso = toIso({ year: y, month: m, day: d });
    return isValidIso(iso) ? iso : null;
  }
  return null;
}

export const DEFAULT_REMINDER_TIME = '09:00';

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * Epoch ms (local time) at which a reminder should fire: the due moment minus `minutesBefore`.
 * A date without a time is due at 09:00 (an all-day item should still wake you up in the morning).
 */
export function reminderFireAt(date: string, time: string, minutesBefore: number): number {
  return dueAt(date, time) - minutesBefore * 60_000;
}

export function dueAt(date: string, time: string): number {
  const { year, month, day } = fromIso(date);
  const [h, m] = (isValidTime(time) ? time : DEFAULT_REMINDER_TIME).split(':').map(Number);
  return new Date(year, month - 1, day, h ?? 9, m ?? 0, 0, 0).getTime();
}

/** Reminder choices offered in the UI: minutes before the due moment (0 = at the time). */
export const REMINDER_OFFSETS: readonly number[] = [0, 5, 15, 30, 60, 1440];
