import { baseName } from './filter';
import type { ProjectTests, TestEntry } from './types';

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const HEADER = /The following Tests are available/i;
/** Lines of normal `dotnet test` chatter that may be indented but are never test names. */
const NOISE = /^(Test run|Build|Starting|A total|Passed!|Failed!|warning|error|Restore|Determining|Skipped!|Total tests)/i;
const NAME = /^[\p{L}_][\p{L}\p{N}_.+<>,`'"=:\-[\]() ]*$/u;

/**
 * Parses `dotnet test --list-tests` output. Normal case: names are indented below “The following Tests are available:”.
 * Localised/odd output (no English header): falls back to indented identifier-looking lines, reported with `fallback: true`.
 */
export function parseListTests(rawLines: readonly string[]): { names: string[]; fallback: boolean } {
  const lines = rawLines.map((l) => l.replace(ANSI, '').replace(/\r$/, ''));
  const out: string[] = [];
  const at = lines.findIndex((l) => HEADER.test(l));
  if (at >= 0) {
    for (const raw of lines.slice(at + 1)) {
      if (/^\s{2,}\S/.test(raw)) out.push(raw.trim());
      else if (raw.trim() && out.length) break;
    }
    return { names: [...new Set(out)], fallback: false };
  }
  for (const raw of lines) {
    if (/^\s{4,}\S/.test(raw)) {
      const t = raw.trim();
      if (!NOISE.test(t) && NAME.test(t) && !/\b(error|warning)\s+\w+\d+:/i.test(t)) out.push(t);
    }
  }
  return { names: [...new Set(out)], fallback: true };
}

const norm = (s: string): string => s.replace(/\+/g, '.');

/**
 * Merges the real list into the static tree. Static wins for location, the real list wins for existence.
 * NUnit/MSTest list bare method names, xUnit lists fully qualified names → match exact id, else unique `.name` suffix.
 */
export function mergeListed(p: ProjectTests, listed: readonly string[], now = Date.now()): ProjectTests {
  if (!listed.length) return { ...p, realAt: now, realError: 'The test host listed no tests.' };
  const byId = new Map<string, TestEntry>();
  const byNorm = new Map<string, TestEntry[]>();
  for (const e of p.entries) {
    byId.set(e.id, e);
    byId.set(norm(e.id), e);
    const list = byNorm.get(e.name) ?? [];
    list.push(e);
    byNorm.set(e.name, list);
  }
  const matched = new Set<TestEntry>();
  const extra = new Map<string, TestEntry>();
  const theories = new Set<TestEntry>();
  for (const name of listed) {
    const base = baseName(name);
    const hasRows = name.trim() !== base;
    const exact = byId.get(base) ?? byId.get(norm(base));
    let hits: TestEntry[] = exact ? [exact] : [];
    if (!hits.length) {
      const short = base.slice(base.lastIndexOf('.') + 1);
      const cands = (byNorm.get(short) ?? []).filter((e) => base === short || norm(e.id).endsWith(`.${norm(base)}`));
      hits = cands;
    }
    if (hits.length) {
      for (const h of hits) {
        matched.add(h);
        if (hasRows) theories.add(h);
      }
      continue;
    }
    if (extra.has(base)) continue;
    const dot = base.lastIndexOf('.');
    const cls = dot > 0 ? base.slice(0, dot) : '(unknown class)';
    const ns = cls.includes('.') ? cls.slice(0, cls.lastIndexOf('.')) : '';
    const fw = p.frameworks[0] ?? 'xunit';
    extra.set(base, { key: `${p.path}::${base}`, id: base, project: p.path, ns, cls, name: dot > 0 ? base.slice(dot + 1) : base, framework: fw, theory: dot < 0 || hasRows, skip: false, source: 'real' });
  }
  // Static entries absent from the real list are dropped only when naming provably aligned (something matched).
  const keepUnmatched = matched.size === 0;
  const entries: TestEntry[] = [];
  for (const e of p.entries) {
    if (matched.has(e)) entries.push({ ...e, source: 'both', theory: e.theory || theories.has(e) });
    else if (keepUnmatched) entries.push(e);
  }
  entries.push(...extra.values());
  return { ...p, entries, realAt: now, realError: undefined };
}
