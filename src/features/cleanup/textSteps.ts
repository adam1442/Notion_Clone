/** Pure text transforms (no platform access). */
export const trimTrailingWhitespace = (t: string): string => t.replace(/[ \t]+$/gm, '');

export function ensureFinalNewline(t: string): string {
  if (t.length === 0 || t.endsWith('\n')) return t;
  return t + (t.includes('\r\n') ? '\r\n' : '\n');
}

export const TEXT_STEPS: Record<string, (t: string) => string> = { trimWhitespace: trimTrailingWhitespace, finalNewline: ensureFinalNewline };
