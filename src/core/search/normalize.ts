/**
 * Persian-aware text normalisation for full-text matching (pure, no DOM).
 *
 * Both the indexed text and the user's query go through `normalizeText`, so any two spellings that a
 * Persian reader considers "the same word" collapse to one key:
 *  - Arabic yeh / alef maksura / yeh-with-hamza  -> Persian yeh (ی); Arabic kaf (ك, ڪ) -> Persian kaf (ک)
 *  - alef variants (أ إ آ ٱ) -> ا, teh marbuta / heh variants (ة ە ھ ہ ۀ) -> ه
 *  - harakat / diacritics (اعراب), dagger alef and every other combining mark are removed (NFKD, then drop \p{Mn})
 *  - tatweel (ـ), ZWNJ, ZWJ and bidi control characters are removed, so "می‌روم" matches "میروم"
 *  - Persian (۰-۹) and Arabic-Indic (٠-٩) digits -> Latin digits
 *  - Latin letters are lower-cased (and lose their accents through the same NFKD step)
 *
 * This is a superset of `core/query/text.ts#normalizeText` (used by database filters); it is kept
 * separate so that already-shipped filter behaviour does not change (see ADR-0007).
 */

const COMBINING_MARKS = /\p{Mn}/gu;
/** Tatweel, zero-width characters (ZWSP/ZWNJ/ZWJ), LRM/RLM, bidi embeddings/isolates, BOM. */
const INVISIBLES = /[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const CHAR_MAP: Readonly<Record<string, string>> = {
  ي: 'ی',
  ى: 'ی',
  ې: 'ی',
  ێ: 'ی',
  ك: 'ک',
  ڪ: 'ک',
  ٱ: 'ا',
  ة: 'ه',
  ە: 'ه',
  ھ: 'ه',
  ہ: 'ه',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const MAPPED = /[يىېێكڪٱةەھہ٠-٩۰-۹]/g;

export function normalizeText(input: string): string {
  if (input === '') return '';
  return input
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .replace(INVISIBLES, '')
    .replace(MAPPED, (ch) => CHAR_MAP[ch] ?? ch)
    .toLowerCase();
}

const NON_WORD = /[^\p{L}\p{N}]+/u;

/** Normalises, then splits on anything that is not a letter or a digit (covers ، ؛ ؟ « » and Latin punctuation). */
export function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(NON_WORD)
    .filter((token) => token !== '');
}

/** True if `word` (any spelling) starts with one of the already-normalised query terms. */
export function matchesAnyTerm(word: string, terms: readonly string[]): boolean {
  const normalised = normalizeText(word);
  return terms.some((term) => normalised.includes(term));
}
