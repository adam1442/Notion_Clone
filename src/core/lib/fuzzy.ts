/**
 * Fuzzy matching tuned for Persian + English. Pure TS (no React) so the slash menu, the page
 * picker and (later) global search share one algorithm.
 *
 * Normalisation makes visually identical Persian spellings equal:
 *  - Arabic ي/ك (U+064A/U+0643) → Persian ی/ک, ة → ه
 *  - Persian/Arabic-Indic digits → ASCII digits
 *  - diacritics (harakat), tatweel and ZWNJ (نیم‌فاصله) are dropped, so "می‌خواهم" matches "میخواهم"
 *  - آ is decomposed to ا (NFD + diacritic stripping) so typing "اب" finds "آب"
 */

const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const IGNORED = /\u200C|\u200D|\u0640|\u200E|\u200F/g;

const CHAR_MAP: Readonly<Record<string, string>> = {
  ي: 'ی',
  ك: 'ک',
  ة: 'ه',
  ۀ: 'ه',
  أ: 'ا',
  إ: 'ا',
  ؤ: 'و',
};

export function normalizeSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(IGNORED, '')
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[يكةۀأإؤ]/g, (c) => CHAR_MAP[c] ?? c)
    .toLowerCase()
    .trim();
}

/** Score of `query` against one haystack. 0 means "no match"; higher is better. */
export function fuzzyScore(query: string, haystack: string): number {
  const q = normalizeSearch(query);
  const h = normalizeSearch(haystack);
  if (q === '') return 1;
  if (h === '') return 0;
  if (h === q) return 100;
  if (h.startsWith(q)) return 80;
  if (h.split(/[\s\-_/]+/).some((word) => word.startsWith(q))) return 60;
  if (h.includes(q)) return 40;
  if (q.length >= 2) {
    // Subsequence ("hdg" → "heading"): characters in order, gaps allowed.
    let cursor = 0;
    for (const ch of h) {
      if (ch === q[cursor]) cursor += 1;
      if (cursor === q.length) return 15;
    }
  }
  return 0;
}

export interface SearchField {
  text: string;
  /** Multiplier: titles weigh more than descriptions. */
  weight: number;
}

/** Returns items with score > 0, best first; stable for equal scores (keeps catalogue order). */
export function fuzzyFilter<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly SearchField[],
): T[] {
  if (normalizeSearch(query) === '') return [...items];
  const scored: Array<{ item: T; score: number; index: number }> = [];
  items.forEach((item, index) => {
    let best = 0;
    for (const field of fields(item)) {
      best = Math.max(best, fuzzyScore(query, field.text) * field.weight);
    }
    if (best > 0) scored.push({ item, score: best, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((entry) => entry.item);
}
