let counter = 0;

/** Process-unique, short, human-readable id (not cryptographically random). */
export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${counter.toString(36)}`;
}
