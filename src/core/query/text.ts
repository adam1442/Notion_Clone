const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Canonical form for case-/script-insensitive matching: Persian and Arabic digits become ASCII,
 * Arabic yeh/kaf become the Persian letters, ZWNJ and tatweel vanish, Latin letters lower-case.
 * Used by text filters and database search so "علي" finds "علی" and "۱۲" finds "12".
 */
export function normalizeText(input: string): string {
  let out = '';
  for (const ch of input) {
    const arabic = ARABIC_INDIC.indexOf(ch);
    if (arabic >= 0) {
      out += String(arabic);
      continue;
    }
    const persian = PERSIAN_DIGITS.indexOf(ch);
    if (persian >= 0) {
      out += String(persian);
      continue;
    }
    switch (ch) {
      case 'ي':
      case 'ى':
        out += 'ی';
        break;
      case 'ك':
        out += 'ک';
        break;
      case '\u200c':
      case 'ـ':
        break;
      default:
        out += ch.toLowerCase();
    }
  }
  return out;
}

/** Parses a number typed by a human: Persian digits, Arabic decimal/thousands separators, commas. */
export function parseLooseNumber(input: string): number | null {
  const cleaned = normalizeText(input)
    .replace(/[\s,٬،]/g, '')
    .replace(/٫/g, '.')
    .replace(/%$/, '');
  if (cleaned === '' || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}
