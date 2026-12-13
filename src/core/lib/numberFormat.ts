import type { NumberFormat } from '../model/database';
import type { DigitsKind, Language } from '../model/types';

const cache = new Map<string, Intl.NumberFormat>();

function numberFormatter(
  key: string,
  locale: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  let found = cache.get(key);
  if (!found) {
    found = new Intl.NumberFormat(locale, options);
    cache.set(key, found);
  }
  return found;
}

/**
 * Display text of a number cell. `percent` shows the stored value as percentage points (50 → 50%),
 * which is how people type it. `currency` uses Rial for Persian and US dollars for English UI; the
 * stored value is always the raw number. Digits follow the user's numeral setting.
 */
export function formatNumberValue(
  value: number,
  format: NumberFormat | undefined,
  { language, digits }: { language: Language; digits: DigitsKind },
): string {
  const locale = `${language === 'fa' ? 'fa-IR' : 'en-US'}-u-nu-${digits === 'fa' ? 'arabext' : 'latn'}`;
  switch (format) {
    case 'percent':
      return `${numberFormatter(`p|${locale}`, locale, { maximumFractionDigits: 6 }).format(value)}٪`.replace(
        '٪',
        language === 'fa' ? '٪' : '%',
      );
    case 'currency': {
      const currency = language === 'fa' ? 'IRR' : 'USD';
      return numberFormatter(`c|${locale}`, locale, {
        style: 'currency',
        currency,
        maximumFractionDigits: currency === 'IRR' ? 0 : 2,
      }).format(value);
    }
    default:
      return numberFormatter(`n|${locale}`, locale, { maximumFractionDigits: 10 }).format(value);
  }
}
