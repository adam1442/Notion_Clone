/**
 * Tonal palette names shared by highlight, text colour, block colour and callouts. The actual
 * colours live only in features/editor/tones.css (per theme); a unit test parses that file and
 * asserts WCAG AA contrast for every tone in both themes, so there is one source of truth.
 */
export const TONES = ['gray', 'red', 'yellow', 'green', 'blue', 'purple'] as const;
export type Tone = (typeof TONES)[number];

export function isTone(value: unknown): value is Tone {
  return typeof value === 'string' && (TONES as readonly string[]).includes(value);
}

/** Five callout variants: a subset of the tones (purple is reserved for inline colour). */
export const CALLOUT_VARIANTS = ['gray', 'blue', 'green', 'yellow', 'red'] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export function isCalloutVariant(value: unknown): value is CalloutVariant {
  return typeof value === 'string' && (CALLOUT_VARIANTS as readonly string[]).includes(value);
}

export const CALLOUT_ICONS: Readonly<Record<CalloutVariant, string>> = {
  gray: '📝',
  blue: '💡',
  green: '✅',
  yellow: '⚠️',
  red: '🚨',
};
