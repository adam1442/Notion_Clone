import { normalizeText } from './normalize';

export interface SnippetPart {
  text: string;
  hit: boolean;
}

/**
 * Builds a short excerpt around the first match with the matching words flagged.
 * It works word by word on the *original* text (normalisation may delete characters, so offsets of the
 * normalised string cannot be mapped back); a word is a hit when its normalised form contains a query term.
 * Returns null when no word matches (e.g. the hit was in the title only).
 */
export function buildSnippet(
  text: string,
  terms: readonly string[],
  radius = 8,
): SnippetPart[] | null {
  const usable = terms.filter((term) => term !== '');
  if (usable.length === 0) return null;
  const words = text.split(/\s+/).filter((word) => word !== '');
  const isHit = (word: string): boolean => {
    const normalised = normalizeText(word);
    return usable.some((term) => normalised.includes(term));
  };
  const first = words.findIndex(isHit);
  if (first < 0) return null;
  const from = Math.max(0, first - radius);
  const to = Math.min(words.length, first + radius + 1);
  const parts: SnippetPart[] = [];
  const push = (value: string, hit: boolean): void => {
    const last = parts[parts.length - 1];
    if (last && last.hit === hit) last.text += value;
    else parts.push({ text: value, hit });
  };
  if (from > 0) push('… ', false);
  for (let i = from; i < to; i += 1) {
    const word = words[i] ?? '';
    push(word, isHit(word));
    if (i < to - 1) push(' ', false);
  }
  if (to < words.length) push(' …', false);
  return parts;
}
