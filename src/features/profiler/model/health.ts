/**
 * Health summary behind an interface. THE FORMULA HERE IS A PLACEHOLDER ("placeholder-v1", documented in
 * docs/profiler/UI_SHELL.md): Agent 10 replaces `placeholderHealth` with the Insights engine by providing another
 * `HealthSummarizer`. Nothing else in the UI depends on how the score is computed.
 */
export type Tone = 'ok' | 'warn' | 'bad';

export interface HealthInput {
  durationMs: number;
  /** % of the recording spent in GC (measured by the runtime). null = not known. */
  timeInGcPercent: number | null;
  maxGcPauseMs: number | null;
  /** UI freezes (Suspected). null = the UI thread was not sampled. */
  freezes: { janky: number; freeze: number; hang: number; longestMs: number } | null;
  exceptionsTotal: number | null;
  lostEvents: number | null;
}

export interface HealthItem { id: 'gc' | 'gcPause' | 'freezes' | 'exceptions'; tone: Tone; penalty: number }

export interface HealthSummary {
  /** 0–100, null when there was nothing to judge. */
  score: number | null;
  label: 'healthy' | 'attention' | 'problems' | 'unknown';
  problems: number;
  warnings: number;
  healthy: number;
  items: HealthItem[];
  formula: string;
}

export type HealthSummarizer = (input: HealthInput) => HealthSummary;

/** Thresholds (documented): warn / bad. */
export const THRESHOLDS = {
  gcPercent: { warn: 10, bad: 20 },
  gcPauseMs: { warn: 200, bad: 500 },
  exceptionsPerSecond: { warn: 10, bad: 100 },
} as const;

export const placeholderHealth: HealthSummarizer = (i) => {
  const items: HealthItem[] = [];
  const secs = Math.max(1, i.durationMs / 1000);

  if (i.timeInGcPercent !== null) {
    const p = i.timeInGcPercent;
    items.push(p >= THRESHOLDS.gcPercent.bad ? { id: 'gc', tone: 'bad', penalty: 25 } : p >= THRESHOLDS.gcPercent.warn ? { id: 'gc', tone: 'warn', penalty: 12 } : { id: 'gc', tone: 'ok', penalty: 0 });
  }
  if (i.maxGcPauseMs !== null) {
    const p = i.maxGcPauseMs;
    items.push(p >= THRESHOLDS.gcPauseMs.bad ? { id: 'gcPause', tone: 'bad', penalty: 15 } : p >= THRESHOLDS.gcPauseMs.warn ? { id: 'gcPause', tone: 'warn', penalty: 8 } : { id: 'gcPause', tone: 'ok', penalty: 0 });
  }
  if (i.freezes) {
    const f = i.freezes;
    if (f.freeze + f.hang > 0) items.push({ id: 'freezes', tone: 'bad', penalty: Math.min(40, f.hang * 25 + f.freeze * 15) });
    else if (f.janky > 0) items.push({ id: 'freezes', tone: 'warn', penalty: Math.min(10, f.janky * 3) });
    else items.push({ id: 'freezes', tone: 'ok', penalty: 0 });
  }
  if (i.exceptionsTotal !== null) {
    const rate = i.exceptionsTotal / secs;
    items.push(rate >= THRESHOLDS.exceptionsPerSecond.bad ? { id: 'exceptions', tone: 'bad', penalty: 20 } : rate >= THRESHOLDS.exceptionsPerSecond.warn ? { id: 'exceptions', tone: 'warn', penalty: 10 } : { id: 'exceptions', tone: 'ok', penalty: 0 });
  }

  const count = (t: Tone): number => items.filter((x) => x.tone === t).length;
  const problems = count('bad');
  const warnings = count('warn');
  const score = items.length === 0 ? null : Math.max(0, Math.min(100, 100 - items.reduce((s, x) => s + x.penalty, 0)));
  const label: HealthSummary['label'] = score === null ? 'unknown' : problems > 0 ? 'problems' : warnings > 0 ? 'attention' : 'healthy';
  return { score, label, problems, warnings, healthy: count('ok'), items, formula: 'placeholder-v1' };
};

/** The summarizer in use. Agent 10 swaps it. */
export const healthSummarizer: { current: HealthSummarizer } = { current: placeholderHealth };
