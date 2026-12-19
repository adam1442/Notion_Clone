import { CS_RESERVED_KEYWORDS } from '@/features/project/namespace';

export type KeyStyle = 'PascalCase' | 'Snake_Case' | 'keep';

/** Same rules as StronglyTypedResourceBuilder.VerifyResourceName: invalid chars → `_`, leading digit / keyword → `_` prefix. */
export function sanitizeResourceKey(name: string): string {
  let s = name.replace(/[^\p{L}\p{Nd}_]/gu, '_');
  if (s === '') s = '_';
  if (/^\p{Nd}/u.test(s)) s = `_${s}`;
  if (CS_RESERVED_KEYWORDS.has(s)) s = `_${s}`;
  return s;
}

/** Suggests a key from display text. Latin words are cased by `style`; Persian/other letters are kept (valid C# identifiers). */
export function suggestKey(text: string, style: KeyStyle = 'PascalCase'): string {
  const words = text.normalize('NFC').replace(/[^\p{L}\p{Nd}]+/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (words.length === 0) return 'Text';
  const cap = (w: string): string => (/^[A-Za-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w);
  let k = style === 'Snake_Case' ? words.map(cap).join('_') : style === 'keep' ? words.join('_') : words.map(cap).join('');
  if (k.length > 48) k = k.slice(0, 48);
  return sanitizeResourceKey(k);
}

export function uniqueKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; i < 10000; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}_${Date.now()}`;
}

const CULTURE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
export const isCultureName = (s: string): boolean => CULTURE_RE.test(s);
