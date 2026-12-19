import { baseName } from './filter';
import type { Outcome, RowResult } from './types';

/** TRX (Visual Studio Test Results) parser based on DOMParser. Pure apart from the DOM parser (injectable for Node checks). */
export interface TrxTest {
  /** Fully qualified base name (matches `TestEntry.id` for xUnit; NUnit/MSTest are rebuilt from className + method). */
  id: string;
  display: string;
  outcome: Outcome;
  durationMs: number;
  message?: string;
  stack?: string;
  stdout?: string;
  rows?: RowResult[];
}

export function mapOutcome(raw: string | null | undefined): Outcome {
  switch ((raw ?? '').toLowerCase()) {
    case 'passed': case 'completed': case 'passedbutrunaborted': return 'passed';
    case 'failed': case 'error': case 'timeout': case 'aborted': case 'notrunnable': return 'failed';
    case 'notexecuted': case 'skipped': case 'inconclusive': case 'pending': case 'warning': case 'disconnected': return 'skipped';
    default: return 'notRun';
  }
}

export function parseDuration(d: string | null | undefined): number {
  const m = /^(?:(\d+)\.)?(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(d ?? '');
  if (!m) return 0;
  const days = Number(m[1] ?? 0);
  return (((days * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1000 + Math.round(Number(`0.${m[5] ?? '0'}`) * 1000);
}

const text = (el: Element | undefined | null, tag: string): string | undefined => {
  const n = el?.getElementsByTagName(tag)[0];
  const t = n?.textContent?.trim();
  return t ? t : undefined;
};

function aggregate(rows: RowResult[]): Outcome {
  if (rows.some((r) => r.outcome === 'failed')) return 'failed';
  if (rows.length && rows.every((r) => r.outcome === 'skipped')) return 'skipped';
  return rows.some((r) => r.outcome === 'passed') ? 'passed' : 'notRun';
}

function fqnOf(className: string | undefined, method: string | undefined, testName: string): string {
  const cls = (className ?? '').split(',')[0].trim();
  const m = baseName(method ?? testName);
  if (!m) return baseName(testName);
  if (cls && m.startsWith(`${cls}.`)) return m;
  if (!cls) return m;
  return `${cls}.${m.includes('.') && !m.startsWith(cls) ? m.slice(m.lastIndexOf('.') + 1) : m}`;
}

export function parseTrx(xml: string, parser: DOMParser = new DOMParser()): TrxTest[] {
  const doc = parser.parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return [];
  const defs = new Map<string, { cls?: string; method?: string }>();
  for (const u of Array.from(doc.getElementsByTagName('UnitTest'))) {
    const id = u.getAttribute('id');
    const tm = u.getElementsByTagName('TestMethod')[0];
    if (id) defs.set(id, { cls: tm?.getAttribute('className') ?? undefined, method: tm?.getAttribute('name') ?? undefined });
  }
  const inInner = (el: Element): boolean => {
    for (let p = el.parentElement; p; p = p.parentElement) if (p.tagName === 'InnerResults') return true;
    return false;
  };
  const toRow = (r: Element): RowResult => ({
    name: r.getAttribute('testName') ?? '',
    outcome: mapOutcome(r.getAttribute('outcome')),
    durationMs: parseDuration(r.getAttribute('duration')),
    message: text(r, 'Message'),
    stack: text(r, 'StackTrace'),
  });
  const groups = new Map<string, { display: string; rows: RowResult[]; stdout: string[]; hasParams: boolean }>();
  for (const r of Array.from(doc.getElementsByTagName('UnitTestResult'))) {
    if (inInner(r)) continue;
    const name = r.getAttribute('testName') ?? '';
    const d = defs.get(r.getAttribute('testId') ?? '');
    const id = fqnOf(d?.cls, d?.method, name);
    const g = groups.get(id) ?? { display: name, rows: [], stdout: [], hasParams: false };
    const inner = Array.from(r.getElementsByTagName('InnerResults')[0]?.children ?? []).filter((c) => c.tagName === 'UnitTestResult');
    if (inner.length) {
      g.hasParams = true;
      for (const c of inner) g.rows.push(toRow(c));
    } else {
      g.rows.push(toRow(r));
      if (name.includes('(') && baseName(name) !== name) g.hasParams = true;
    }
    const so = text(r, 'StdOut');
    const se = text(r, 'StdErr');
    if (so) g.stdout.push(so);
    if (se) g.stdout.push(`[stderr]\n${se}`);
    groups.set(id, g);
  }
  const out: TrxTest[] = [];
  for (const [id, g] of groups) {
    const theory = g.hasParams || g.rows.length > 1;
    const failed = g.rows.find((x) => x.outcome === 'failed') ?? g.rows.find((x) => x.message);
    out.push({
      id,
      display: g.display,
      outcome: theory ? aggregate(g.rows) : g.rows[0].outcome,
      durationMs: g.rows.reduce((a, x) => a + x.durationMs, 0),
      message: failed?.message,
      stack: failed?.stack,
      stdout: g.stdout.length ? g.stdout.join('\n') : undefined,
      rows: theory ? g.rows : undefined,
    });
  }
  return out;
}
