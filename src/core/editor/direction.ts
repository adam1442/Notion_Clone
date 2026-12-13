/**
 * First-strong-character direction detection (the same rule as HTML `dir="auto"`, UAX #9 P2/P3).
 * We need our own implementation because `dir="auto"` on a *container* (list, callout, toggle)
 * ignores descendants that carry their own `dir` attribute; the editor therefore resolves the
 * direction of containers from their first text block (see extensions/direction.ts).
 */

export type Direction = 'ltr' | 'rtl';

/** Strong-RTL code points. Digits, comma-like and number-sign characters are weak, not strong. */
function isStrongRtl(cp: number): boolean {
  if (cp >= 0x0590 && cp <= 0x05ff) return true; // Hebrew
  if (cp >= 0x0600 && cp <= 0x06ff) {
    if (cp <= 0x0605) return false; // Arabic number signs (AN)
    if (cp === 0x060c) return false; // Arabic comma (CS)
    if (cp >= 0x0660 && cp <= 0x0669) return false; // Arabic-Indic digits (AN)
    if (cp === 0x066b || cp === 0x066c) return false; // separators
    if (cp === 0x06dd) return false;
    if (cp >= 0x06f0 && cp <= 0x06f9) return false; // Persian digits (EN)
    return true;
  }
  if (cp >= 0x0700 && cp <= 0x08ff) return true; // Syriac, Thaana, NKo, Arabic Ext
  if (cp >= 0xfb1d && cp <= 0xfdff) return cp !== 0xfd3e && cp !== 0xfd3f;
  if (cp >= 0xfe70 && cp <= 0xfeff) return true; // Arabic presentation forms B
  if (cp >= 0x10800 && cp <= 0x10fff) return true;
  if (cp >= 0x1e800 && cp <= 0x1efff) return true;
  return false;
}

const LETTER = /\p{L}/u;

/** Returns the direction of the first strong character, or `null` when there is none. */
export function detectDirection(text: string): Direction | null {
  for (const char of text) {
    const cp = char.codePointAt(0);
    if (cp === undefined) continue;
    if (isStrongRtl(cp)) return 'rtl';
    if (LETTER.test(char)) return 'ltr';
  }
  return null;
}

/** Direction to use when text has no strong character (e.g. only digits or an empty block). */
export function resolveDirection(text: string, fallback: Direction): Direction {
  return detectDirection(text) ?? fallback;
}
