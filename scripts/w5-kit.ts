// Tiny assertion kit shared by the W5 suites.
export interface Row { g: string; n: string; err: string | null }
export const results: Row[] = [];
export const t = (g: string, n: string, fn: () => string | null | void): void => {
  try {
    results.push({ g, n, err: fn() ?? null });
  } catch (e) {
    results.push({ g, n, err: `threw ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}` });
  }
};
export const eq = (a: unknown, b: unknown, what = 'value'): string | null => (JSON.stringify(a) === JSON.stringify(b) ? null : `${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
export const ok = (v: unknown, what: string): string | null => (v ? null : `expected ${what}`);
export const all = (...c: (string | null)[]): string | null => c.find((x) => x !== null) ?? null;
export function finish(title: string): never {
  let failed = 0;
  const groups: Record<string, [number, number]> = {};
  for (const r of results) {
    (groups[r.g] ??= [0, 0])[r.err ? 1 : 0]++;
    if (r.err) {
      failed++;
      console.log(`FAIL [${r.g}] ${r.n}: ${r.err}`);
    }
  }
  console.log(JSON.stringify(groups));
  console.log(failed ? `${title}: ${failed} FAILED of ${results.length}` : `${title}: all ${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
