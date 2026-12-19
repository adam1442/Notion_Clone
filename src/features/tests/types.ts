/** Test Explorer data model (agent 21). Pure types — no platform imports. */
export type Framework = 'xunit' | 'nunit' | 'mstest';
export type Outcome = 'passed' | 'failed' | 'skipped' | 'notRun' | 'running' | 'queued';

export const FRAMEWORK_LABEL: Record<Framework, string> = { xunit: 'xUnit', nunit: 'NUnit', mstest: 'MSTest' };

export interface TestEntry {
  /** `${project}::${id}` — unique across projects. */
  key: string;
  /** Fully qualified base name without parameters (`Ns.Outer+Inner.Method`). */
  id: string;
  project: string;
  ns: string;
  /** Fully qualified class name (nested types joined with `+`). */
  cls: string;
  name: string;
  file?: string;
  /** 1-based line of the method name. */
  line?: number;
  framework: Framework;
  /** Data driven (rows appear as children). Theories are filtered with `~`. */
  theory: boolean;
  /** `[Fact(Skip=…)]`, `[Ignore]`, `[Explicit]`. */
  skip: boolean;
  /** static = found in source only, real = only in `--list-tests`, both = reconciled. */
  source: 'static' | 'real' | 'both';
}

export interface ClassLoc {
  file: string;
  line: number;
}

export interface ProjectTests {
  path: string;
  name: string;
  dir: string;
  assembly: string;
  tfms: string[];
  frameworks: Framework[];
  entries: TestEntry[];
  classes: Record<string, ClassLoc>;
  staticAt?: number;
  realAt?: number;
  realError?: string;
}

export interface RowResult {
  name: string;
  outcome: Outcome;
  durationMs: number;
  message?: string;
  stack?: string;
}

export interface TestResult {
  outcome: Outcome;
  durationMs: number;
  message?: string;
  stack?: string;
  stdout?: string;
  rows?: RowResult[];
  at: number;
}

/** One `dotnet test` invocation: a project plus a filter (undefined = everything in the project). */
export interface RunScope {
  project: string;
  filter?: string;
  ids: string[];
  label: string;
}

export interface Counters {
  passed: number;
  failed: number;
  skipped: number;
  notRun: number;
  total: number;
  durationMs: number;
}

export const emptyCounters = (): Counters => ({ passed: 0, failed: 0, skipped: 0, notRun: 0, total: 0, durationMs: 0 });
