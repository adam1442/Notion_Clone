import { useMemo } from 'react';
import { formatIsoDate, intlLocale, type DateFormatOptions } from '@/core/lib/date';
import { formatNumberValue } from '@/core/lib/numberFormat';
import type { NumberFormat } from '@/core/model/database';
import { toDateSpan } from '@/core/query/values';
import type { PropValue } from '@/core/model/types';
import { useSettingsStore } from '@/store/settingsStore';

export interface DbFormat {
  /** Text for a date cell value (single date, range or timestamp). */
  date: (value: PropValue) => string;
  /** "March 2025" / "فروردین ۱۴۰۴": the month (in the user's calendar) a bucket start falls in. */
  month: (iso: string) => string;
  number: (value: number, format: NumberFormat | undefined) => string;
  language: 'fa' | 'en';
  calendar: 'jalali' | 'gregorian';
}

/** Date/number formatting bound to the user's language, calendar and digit settings. */
export function useDbFormat(): DbFormat {
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  return useMemo(() => {
    const options: DateFormatOptions = { language, calendar, digits };
    return {
      language,
      calendar,
      date: (value) => {
        const span = toDateSpan(value);
        if (!span) return '';
        const start = formatIsoDate(span.start, options);
        return span.end ? `${start} → ${formatIsoDate(span.end, options)}` : start;
      },
      month: (iso) => {
        const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
        return new Intl.DateTimeFormat(intlLocale(options), {
          year: 'numeric',
          month: 'long',
        }).format(new Date(y, m - 1, d));
      },
      number: (value, format) => formatNumberValue(value, format, { language, digits }),
    };
  }, [language, calendar, digits]);
}
