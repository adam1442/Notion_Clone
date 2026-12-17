import { collect, type CheckResult } from '../../dev/checkKit';
import { colorChecks, formatChecks } from './checksFormat';
import { refactorChecks } from './checksRefactor';
import { templateChecks } from './checksTemplates';

export interface X3Summary {
  results: CheckResult[];
  ms: number;
}

/** Whole X3 suite (headless: `node scripts/xaml-x3-checks.mjs`; browser: `#/dev/xaml-format`). */
export async function runX3Checks(): Promise<X3Summary> {
  const t0 = Date.now();
  const { results, report } = collect();
  colorChecks(report);
  formatChecks(report);
  await refactorChecks(report);
  templateChecks(report);
  return { results, ms: Date.now() - t0 };
}
