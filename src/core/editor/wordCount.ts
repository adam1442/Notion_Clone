/**
 * Word counting for the writing goal. A "word" is a run of letters/digits that may be joined by an
 * apostrophe, hyphen or ZWNJ (U+200C, which Persian uses *inside* words: "می‌روم" is one word).
 */
const WORD = /[\p{L}\p{N}]+(?:[\u200c'’-][\p{L}\p{N}]+)*/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

export function goalProgress(words: number, goal: number): number {
  return goal <= 0 ? 0 : Math.min(1, words / goal);
}
