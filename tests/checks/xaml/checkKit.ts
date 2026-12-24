export interface CheckResult {
  group: string;
  name: string;
  ok: boolean;
  detail?: string;
}
export type Report = (group: string, name: string, failure: string | null) => void;

/** Splits `text|more` at the caret marker. */
export function caret(src: string): { text: string; offset: number } {
  const i = src.indexOf('|');
  return { text: src.slice(0, i) + src.slice(i + 1), offset: i };
}

export function collect(): { results: CheckResult[]; report: Report } {
  const results: CheckResult[] = [];
  return { results, report: (group, name, failure) => void results.push({ group, name, ok: failure === null, detail: failure ?? undefined }) };
}

export const eq = (a: unknown, b: unknown, what = 'value'): string | null => (JSON.stringify(a) === JSON.stringify(b) ? null : `${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
export const truthy = (v: unknown, what: string): string | null => (v ? null : `expected ${what}`);
export const first = (...checks: (string | null)[]): string | null => checks.find((c) => c !== null) ?? null;
