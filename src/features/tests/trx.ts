/** Minimal TRX (Visual Studio Test Results) parser — pure, regex based, tolerant of unknown content. */
export type TestOutcome = 'Passed' | 'Failed' | 'NotExecuted' | string;

export interface TestResult {
  name: string;
  outcome: TestOutcome;
  durationMs: number;
  message?: string;
  stack?: string;
}

const unescape = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attr = (a: string, n: string): string | undefined => { const m = new RegExp(`\\b${n}="([^"]*)"`).exec(a); return m ? unescape(m[1]) : undefined; };

function durationMs(d?: string): number {
  const m = /^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(d ?? '');
  return m ? ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Math.round(Number(`0.${m[4] ?? '0'}`) * 1000) : 0;
}

export function parseTrx(xml: string): TestResult[] {
  const out: TestResult[] = [];
  for (const m of xml.matchAll(/<UnitTestResult\b([^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g)) {
    const name = attr(m[1], 'testName');
    if (!name) continue;
    const body = m[2] ?? '';
    const message = /<Message>([\s\S]*?)<\/Message>/.exec(body)?.[1];
    const stack = /<StackTrace>([\s\S]*?)<\/StackTrace>/.exec(body)?.[1];
    out.push({ name, outcome: attr(m[1], 'outcome') ?? 'NotExecuted', durationMs: durationMs(attr(m[1], 'duration')), message: message ? unescape(message).trim() : undefined, stack: stack ? unescape(stack).trim() : undefined });
  }
  return out;
}

export const summarize = (r: readonly TestResult[]): { passed: number; failed: number; skipped: number; total: number } => ({
  passed: r.filter((t) => t.outcome === 'Passed').length,
  failed: r.filter((t) => t.outcome === 'Failed').length,
  skipped: r.filter((t) => t.outcome !== 'Passed' && t.outcome !== 'Failed').length,
  total: r.length,
});
