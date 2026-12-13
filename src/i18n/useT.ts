import { useMemo } from 'react';
import {
  formatDateTime,
  formatDigits,
  formatNumber,
  type DateFormatOptions,
} from '@/core/lib/date';
import { useSettingsStore } from '@/store/settingsStore';
import { createTranslator, DIRECTION, type Translator } from './index';

/** Translator bound to the active language. Re-renders the caller when the language changes. */
export function useT(): Translator {
  const language = useSettingsStore((s) => s.language);
  return useMemo(() => createTranslator(language), [language]);
}

export function useDirection(): 'rtl' | 'ltr' {
  return DIRECTION[useSettingsStore((s) => s.language)];
}

export interface Formatters {
  dateTime: (timestamp: number) => string;
  number: (value: number) => string;
  digits: (text: string) => string;
}

/** Date/number formatting following the user's calendar and numeral settings. */
export function useFormat(): Formatters {
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  return useMemo(() => {
    const options: DateFormatOptions = { language, calendar, digits };
    return {
      dateTime: (timestamp) => formatDateTime(timestamp, options),
      number: (value) => formatNumber(value, digits),
      digits: (text) => formatDigits(text, digits),
    };
  }, [language, calendar, digits]);
}
