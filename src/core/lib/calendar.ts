import type { CalendarKind } from '../model/types';

/**
 * Calendar arithmetic for the date picker. Dates are stored as Gregorian ISO strings
 * (`YYYY-MM-DD`); the Jalali calendar is purely a *view* over them. The Jalali↔Gregorian
 * conversion is the classic arithmetic algorithm (33-year cycle), valid for 1–3000 AP, and is
 * verified against known dates in calendar.test.ts.
 */

const G_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const J_DAYS = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
const div = (a: number, b: number): number => Math.trunc(a / b);

export interface YMD {
  year: number;
  month: number; // 1-based
  day: number;
}

export function gregorianToJalali(gy: number, gm: number, gd: number): YMD {
  const y = gy - 1600;
  const m = gm - 1;
  let dayNo = 365 * y + div(y + 3, 4) - div(y + 99, 100) + div(y + 399, 400);
  for (let i = 0; i < m; i += 1) dayNo += G_DAYS[i] ?? 0;
  if (m > 1 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) dayNo += 1;
  dayNo += gd - 1;
  let j = dayNo - 79;
  const cycle = div(j, 12053);
  j %= 12053;
  let jy = 979 + 33 * cycle + 4 * div(j, 1461);
  j %= 1461;
  if (j >= 366) {
    jy += div(j - 1, 365);
    j = (j - 1) % 365;
  }
  let i = 0;
  while (i < 11 && j >= (J_DAYS[i] ?? 0)) {
    j -= J_DAYS[i] ?? 0;
    i += 1;
  }
  return { year: jy, month: i + 1, day: j + 1 };
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): YMD {
  const y = jy - 979;
  const m = jm - 1;
  let jDay = 365 * y + div(y, 33) * 8 + div((y % 33) + 3, 4);
  for (let i = 0; i < m; i += 1) jDay += J_DAYS[i] ?? 0;
  jDay += jd - 1;
  let g = jDay + 79;
  let gy = 1600 + 400 * div(g, 146097);
  g %= 146097;
  let leap = true;
  if (g >= 36525) {
    g -= 1;
    gy += 100 * div(g, 36524);
    g %= 36524;
    if (g >= 365) g += 1;
    else leap = false;
  }
  gy += 4 * div(g, 1461);
  g %= 1461;
  if (g >= 366) {
    leap = false;
    g -= 1;
    gy += div(g, 365);
    g %= 365;
  }
  let i = 0;
  while (g >= (G_DAYS[i] ?? 0) + (i === 1 && leap ? 1 : 0)) {
    g -= (G_DAYS[i] ?? 0) + (i === 1 && leap ? 1 : 0);
    i += 1;
  }
  return { year: gy, month: i + 1, day: g + 1 };
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

export function toIso({ year, month, day }: YMD): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function fromIso(iso: string): YMD {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { year: y ?? 1970, month: m ?? 1, day: d ?? 1 };
}

export function addDaysIso(iso: string, days: number): string {
  const { year, month, day } = fromIso(iso);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return toIso({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  const { year, month, day } = fromIso(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function todayIso(now = new Date()): string {
  return toIso({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

/** Year/month of an ISO date as shown in the given calendar. */
export function monthOf(kind: CalendarKind, iso: string): { year: number; month: number } {
  const g = fromIso(iso);
  if (kind === 'gregorian') return { year: g.year, month: g.month };
  const j = gregorianToJalali(g.year, g.month, g.day);
  return { year: j.year, month: j.month };
}

export function monthLength(kind: CalendarKind, year: number, month: number): number {
  if (kind === 'gregorian') return new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 12) return J_DAYS[month - 1] ?? 30;
  // Esfand has 30 days in a leap year: probe by round-tripping day 30.
  const g = jalaliToGregorian(year, 12, 30);
  const back = gregorianToJalali(g.year, g.month, g.day);
  return back.year === year && back.month === 12 && back.day === 30 ? 30 : 29;
}

export function shiftMonth(
  kind: CalendarKind,
  ym: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  void kind; // both calendars have 12 months; kept in the signature for call-site clarity
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

export function firstOfMonthIso(kind: CalendarKind, year: number, month: number): string {
  return kind === 'gregorian'
    ? toIso({ year, month, day: 1 })
    : toIso(jalaliToGregorian(year, month, 1));
}

export interface CalendarDay {
  iso: string;
  /** Day number in the displayed calendar (Jalali day for Jalali). */
  day: number;
  inMonth: boolean;
}

/** Complete weeks covering a month. `weekStart`: 0 = Sunday … 6 = Saturday. */
export function monthGrid(
  kind: CalendarKind,
  year: number,
  month: number,
  weekStart: number,
): CalendarDay[][] {
  const first = firstOfMonthIso(kind, year, month);
  const length = monthLength(kind, year, month);
  const lead = (weekdayOf(first) - weekStart + 7) % 7;
  const total = Math.ceil((lead + length) / 7) * 7;
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < total; i += 1) {
    const iso = addDaysIso(first, i - lead);
    const shown = monthOf(kind, iso);
    const g = fromIso(iso);
    const day = kind === 'gregorian' ? g.day : gregorianToJalali(g.year, g.month, g.day).day;
    const week = weeks[Math.floor(i / 7)] ?? [];
    week.push({ iso, day, inMonth: shown.year === year && shown.month === month });
    weeks[Math.floor(i / 7)] = week;
  }
  return weeks;
}
