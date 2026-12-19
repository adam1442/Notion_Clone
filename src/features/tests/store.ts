import { create } from 'zustand';
import { emptyCounters, type Counters, type Outcome, type ProjectTests, type RunScope, type TestEntry, type TestResult } from './types';

export type GroupBy = 'project' | 'namespace' | 'outcome';
export type OutcomeFilter = 'all' | 'failed' | 'passed' | 'skipped' | 'notRun';
export type RunPhase = 'queued' | 'building' | 'running' | 'waitingDebugger' | 'debugging';

export interface ActiveRun {
  project: string;
  label: string;
  phase: RunPhase;
  debug: boolean;
  startedAt: number;
  passed: number;
  failed: number;
  skipped: number;
  /** Tests expected in this run (0 = unknown). */
  expected: number;
}

export interface QueuedRun {
  scope: RunScope;
  debug: boolean;
  noBuild?: boolean;
}

interface TestsState {
  projects: Record<string, ProjectTests>;
  /** Result per `TestEntry.key`. */
  results: Record<string, TestResult>;
  active?: ActiveRun;
  queue: QueuedRun[];
  lastScopes: { scopes: RunScope[]; debug: boolean }[];
  tfm: Record<string, string>;
  busy: Record<string, 'static' | 'real'>;
  group: GroupBy;
  filter: OutcomeFilter;
  search: string;
  hidePassed: boolean;
  selected?: string;
  open: Record<string, boolean>;
  lastRunAt?: number;
  /** Bounded tail of the live console output of the current/last run. */
  output: string[];
  outputTitle: string;
}

export const useTests = create<TestsState>(() => ({
  projects: {},
  results: {},
  queue: [],
  lastScopes: [],
  tfm: {},
  busy: {},
  group: 'project',
  filter: 'all',
  search: '',
  hidePassed: false,
  open: {},
  output: [],
  outputTitle: '',
}));

export const allEntries = (s: Pick<TestsState, 'projects'>): TestEntry[] => Object.values(s.projects).flatMap((p) => p.entries);

export function outcomeOf(s: Pick<TestsState, 'results'>, e: TestEntry): Outcome {
  return s.results[e.key]?.outcome ?? 'notRun';
}

/** Totals over the given entries; entries with a `skip` flag and no result count as skipped. */
export function countEntries(s: Pick<TestsState, 'results'>, entries: readonly TestEntry[]): Counters {
  const c = emptyCounters();
  for (const e of entries) {
    const r = s.results[e.key];
    c.total++;
    if (!r) {
      if (e.skip) c.skipped++;
      else c.notRun++;
      continue;
    }
    c.durationMs += r.durationMs;
    if (r.outcome === 'passed') c.passed++;
    else if (r.outcome === 'failed') c.failed++;
    else if (r.outcome === 'skipped') c.skipped++;
    else c.notRun++;
  }
  return c;
}

export const setResults = (patch: Record<string, TestResult>): void => useTests.setState((s) => ({ results: { ...s.results, ...patch } }));

export function entryByKey(key: string): TestEntry | undefined {
  const i = key.indexOf('::');
  const p = useTests.getState().projects[key.slice(0, i)];
  return p?.entries.find((e) => e.key === key);
}

export function failedKeys(project?: string): string[] {
  const s = useTests.getState();
  return allEntries(s).filter((e) => (!project || e.project === project) && s.results[e.key]?.outcome === 'failed').map((e) => e.key);
}

export const patchProject = (path: string, fn: (p: ProjectTests) => ProjectTests): void =>
  useTests.setState((s) => (s.projects[path] ? { projects: { ...s.projects, [path]: fn(s.projects[path]) } } : s));

export function pushOutput(lines: readonly string[], max = 2000): void {
  useTests.setState((s) => {
    const next = s.output.length + lines.length > max ? [...s.output, ...lines].slice(-max) : [...s.output, ...lines];
    return { output: next };
  });
}
