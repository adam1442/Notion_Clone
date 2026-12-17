/** Startup audit helpers built on the User Timing API (marks are cheap; the profiler panel only reads them). */
const PREFIX = 'kk:';
const done = new Set<string>();

export function mark(name: string): void {
  if (typeof performance === 'undefined' || !performance.mark) return;
  try { performance.mark(PREFIX + name); } catch { /* ignore */ }
}

export function markOnce(name: string): void {
  if (done.has(name)) return;
  done.add(name);
  mark(name);
}

export interface StartupRow { name: string; at: number; delta: number }

/** All `kk:*` marks plus browser paint entries, sorted by time. `at` is ms since navigation start. */
export function startupRows(): StartupRow[] {
  const entries: { name: string; at: number }[] = [];
  for (const m of performance.getEntriesByType('mark')) if (m.name.startsWith(PREFIX)) entries.push({ name: m.name.slice(PREFIX.length), at: m.startTime });
  for (const p of performance.getEntriesByType('paint')) entries.push({ name: p.name, at: p.startTime });
  entries.sort((a, b) => a.at - b.at);
  return entries.map((e, i) => ({ ...e, delta: i === 0 ? e.at : e.at - entries[i - 1].at }));
}

/** Budgets from the spec (dev machine): first paint 300 ms, interactive shell 800 ms, editor ready 1500 ms. */
export const STARTUP_BUDGETS: Record<string, number> = { 'first-contentful-paint': 300, 'shell-interactive': 800, 'editor-ready': 1500 };
