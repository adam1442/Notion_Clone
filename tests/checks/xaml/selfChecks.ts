import { collect, type CheckResult } from './checkKit';
import { runParserChecks, runPerfChecks } from './selfChecksParser';
import { runServiceChecks } from './selfChecksService';

export interface CheckSummary {
  results: CheckResult[];
  catalogTypes: number;
  perf: { lines: number; ms: number; mbMs: number };
}

/** Table-driven self-checks for the XAML core (pure TS; run on `#/dev/xaml` and under node). */
export function runAllChecks(): CheckSummary {
  const { results, report } = collect();
  runParserChecks(report);
  const { catalogTypes } = runServiceChecks(report);
  const perf = runPerfChecks(report);
  return { results, catalogTypes, perf };
}
