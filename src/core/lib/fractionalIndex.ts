/**
 * Fractional indexing for sibling order.
 *
 * Each key is a fraction 0.d1d2d3… written in base 62 (digits ordered by ASCII, so plain
 * string comparison equals numeric comparison). To insert between two siblings we compute a
 * key strictly between theirs; no other record is touched. Invariants:
 *   - keys are non-empty and never end in the zero digit ("0"), which keeps a gap available
 *     below every key;
 *   - a < b (lexicographically) is required to generate a key between them.
 *
 * The midpoint routine follows the construction popularised by Figma/rocicorp
 * ("fractional-indexing"), without the integer prefix because we never need an unbounded
 * head: the first key starts mid-range, so there is room on both sides.
 */

export const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const ZERO = DIGITS.charAt(0);

function digitValue(char: string | undefined): number {
  if (char === undefined) return 0;
  const value = DIGITS.indexOf(char);
  if (value < 0) throw new Error(`Invalid fractional index digit: "${char}"`);
  return value;
}

export function isValidKey(key: string): boolean {
  if (key.length === 0 || key.endsWith(ZERO)) return false;
  for (const char of key) if (!DIGITS.includes(char)) return false;
  return true;
}

/** Returns a string strictly between `a` ('' = start) and `b` (null = end). Requires a < b. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    // Skip the shared prefix (treating missing digits of `a` as zeros).
    let n = 0;
    while ((a[n] ?? ZERO) === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const digitA = digitValue(a[0]);
  const digitB = b !== null ? digitValue(b[0]) : BASE;
  if (digitB - digitA > 1) {
    return DIGITS.charAt(Math.round((digitA + digitB) / 2));
  }
  // Adjacent digits: descend one level.
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS.charAt(digitA) + midpoint(a.slice(1), null);
}

export function generateKeyBetween(a: string | null, b: string | null): string {
  if (a !== null && !isValidKey(a)) throw new Error(`Invalid fractional index: "${a}"`);
  if (b !== null && !isValidKey(b)) throw new Error(`Invalid fractional index: "${b}"`);
  if (a !== null && b !== null && a >= b) {
    throw new Error(`Cannot generate a key between "${a}" and "${b}": lower bound must be smaller`);
  }
  return midpoint(a ?? '', b);
}

/**
 * `count` keys in ascending order strictly between a and b.
 *
 * Phase 5 fix: the previous implementation chained every key off the previous one, which halves the
 * remaining space each time, so key length grew ~linearly (a 50,000-row CSV import produced keys thousands
 * of characters long and overflowed the stack). Bisection keeps the length ~log62(count) and the
 * recursion depth ~log2(count).
 */
export function generateNKeysBetween(a: string | null, b: string | null, count: number): string[] {
  if (count <= 0) return [];
  if (count === 1) return [generateKeyBetween(a, b)];
  const middle = generateKeyBetween(a, b);
  const before = Math.floor((count - 1) / 2);
  return [
    ...generateNKeysBetween(a, middle, before),
    middle,
    ...generateNKeysBetween(middle, b, count - 1 - before),
  ];
}
