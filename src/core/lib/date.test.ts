import { describe, expect, it } from 'vitest';
import { createKeyedDebouncer } from './keyedDebounce';
import { formatDate, formatDigits, formatNumber, intlLocale, toPersianDigits } from './date';

// 2024-03-20T12:00:00Z: Nowruz 1403 (1 Farvardin 1403) in the Jalali calendar.
const NOWRUZ = Date.UTC(2024, 2, 20, 12, 0, 0);

describe('digits', () => {
  it('converts only ASCII digits', () => {
    expect(toPersianDigits('Page 12, 3.5')).toBe('Page ۱۲, ۳.۵');
    expect(formatDigits('42', 'latin')).toBe('42');
    expect(formatNumber(7, 'fa')).toBe('۷');
  });
});

describe('formatDate', () => {
  it('builds explicit locale tags', () => {
    expect(intlLocale({ language: 'fa', calendar: 'jalali', digits: 'fa' })).toBe(
      'fa-IR-u-ca-persian-nu-arabext',
    );
    expect(intlLocale({ language: 'en', calendar: 'gregorian', digits: 'latin' })).toBe(
      'en-US-u-ca-gregory-nu-latn',
    );
  });
  it('renders the Jalali year with Persian digits', () => {
    const text = formatDate(NOWRUZ, { language: 'fa', calendar: 'jalali', digits: 'fa' });
    expect(text).toContain('۱۴۰۳');
    expect(text).toContain('فروردین');
  });
  it('renders Jalali with Latin digits when requested', () => {
    const text = formatDate(NOWRUZ, { language: 'fa', calendar: 'jalali', digits: 'latin' });
    expect(text).toContain('1403');
  });
  it('renders Gregorian in English', () => {
    const text = formatDate(NOWRUZ, { language: 'en', calendar: 'gregorian', digits: 'latin' });
    expect(text).toContain('March');
    expect(text).toContain('2024');
  });
});

describe('createKeyedDebouncer', () => {
  it('coalesces writes per key and flushes on demand', async () => {
    const writes: Array<[string, string]> = [];
    const debouncer = createKeyedDebouncer<string>(
      10_000,
      async (key, value) => {
        writes.push([key, value]);
      },
      () => {},
    );
    debouncer.schedule('a', '1');
    debouncer.schedule('a', '2');
    debouncer.schedule('b', 'x');
    expect(debouncer.pendingCount()).toBe(2);
    await debouncer.flush();
    expect(writes.sort()).toEqual([
      ['a', '2'],
      ['b', 'x'],
    ]);
    expect(debouncer.pendingCount()).toBe(0);
  });
  it('reports write failures and supports cancel', async () => {
    const errors: string[] = [];
    const debouncer = createKeyedDebouncer<string>(
      10_000,
      async () => {
        throw new Error('boom');
      },
      (key) => errors.push(key),
    );
    debouncer.schedule('a', '1');
    debouncer.schedule('b', '1');
    debouncer.cancel('b');
    await debouncer.flush();
    expect(errors).toEqual(['a']);
  });
});
