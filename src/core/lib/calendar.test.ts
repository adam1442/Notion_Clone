import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  firstOfMonthIso,
  gregorianToJalali,
  jalaliToGregorian,
  monthGrid,
  monthLength,
  monthOf,
  shiftMonth,
  weekdayOf,
} from './calendar';

describe('Jalali calendar', () => {
  it('converts known Nowruz dates in both directions', () => {
    expect(gregorianToJalali(2024, 3, 20)).toEqual({ year: 1403, month: 1, day: 1 });
    expect(gregorianToJalali(2025, 3, 21)).toEqual({ year: 1404, month: 1, day: 1 });
    expect(jalaliToGregorian(1403, 1, 1)).toEqual({ year: 2024, month: 3, day: 20 });
    expect(gregorianToJalali(2024, 1, 1)).toEqual({ year: 1402, month: 10, day: 11 });
  });

  it('round-trips every day across 1300–1500 (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1300, max: 1500 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 29 }),
        (y, m, d) => {
          const g = jalaliToGregorian(y, m, d);
          expect(gregorianToJalali(g.year, g.month, g.day)).toEqual({ year: y, month: m, day: d });
        },
      ),
    );
  });

  it('knows leap years (Esfand 30) and month lengths', () => {
    expect(monthLength('jalali', 1403, 12)).toBe(30);
    expect(monthLength('jalali', 1404, 12)).toBe(29);
    expect(monthLength('jalali', 1403, 1)).toBe(31);
    expect(monthLength('jalali', 1403, 7)).toBe(30);
    expect(monthLength('gregorian', 2024, 2)).toBe(29);
  });

  it('builds complete weeks starting on the requested weekday', () => {
    const weeks = monthGrid('jalali', 1403, 1, 6); // Saturday-first
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weekdayOf(weeks[0]?.[0]?.iso ?? '')).toBe(6);
    const inMonth = weeks.flat().filter((d) => d.inMonth);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0]?.iso).toBe('2024-03-20');
    const greg = monthGrid('gregorian', 2024, 2, 0);
    expect(greg.flat().filter((d) => d.inMonth)).toHaveLength(29);
  });

  it('shifts months across year boundaries and maps ISO dates to a month', () => {
    expect(shiftMonth('jalali', { year: 1403, month: 12 }, 1)).toEqual({ year: 1404, month: 1 });
    expect(shiftMonth('gregorian', { year: 2024, month: 1 }, -1)).toEqual({
      year: 2023,
      month: 12,
    });
    expect(monthOf('jalali', '2024-03-19')).toEqual({ year: 1402, month: 12 });
    expect(firstOfMonthIso('jalali', 1403, 1)).toBe('2024-03-20');
    expect(addDaysIso('2024-02-28', 2)).toBe('2024-03-01');
  });
});
