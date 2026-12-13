/** Joins class names, skipping falsy values. (Replaces clsx: we only ever need this.) */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
