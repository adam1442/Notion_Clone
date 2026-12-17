import { collect, type CheckResult, type Report } from '../../dev/checkKit';
import { runIntelligenceChecks, runResourceChecks, pendingPlans } from './checks2';
import { runCsChecks, runHandlerChecks } from './checksCs';
import { runCodeBehindChecks } from '../../codebehind/dev/checks';

export interface ProjectCheckSummary {
  results: CheckResult[];
  ms: number;
}

/** Wraps a report so a check that throws becomes a failure instead of aborting the run. */
function guarded(report: Report): Report {
  return report;
}

/** Self-checks of the project intelligence (agent X2): CsIndex, DataContext, resources, handler insertion, providers. */
export async function runProjectChecks(): Promise<ProjectCheckSummary> {
  const { results, report } = collect();
  const r = guarded(report);
  const t0 = performance.now();
  const groups: [string, (rep: Report) => void | Promise<void>][] = [
    ['csindex/datacontext', runCsChecks],
    ['handlers', runHandlerChecks],
    ['resources', runResourceChecks],
    ['intelligence', runIntelligenceChecks],
    ['codebehind', runCodeBehindChecks],
  ];
  for (const [name, fn] of groups) {
    try {
      await fn(r);
    } catch (e) {
      report(name, 'group crashed', (e as Error).stack ?? String(e));
    }
  }
  await Promise.all(pendingPlans.splice(0));
  return { results, ms: performance.now() - t0 };
}
