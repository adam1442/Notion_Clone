// @vitest-environment jsdom
// The pure parser/logic checks that used to ship as "Run Self-Checks" commands. They run here instead of in the product.
import { describe, expect, it } from 'vitest';
import { runEmitSelfChecks } from '@/features/generated/emitPlan';
import { runEfSelfChecks } from '@/features/ef/commands';
import { runCounterSelfChecks } from '@/features/performance/counterParse';
import { runEnableOutputChecks } from '@/features/bindingErrors/enableOutput';
import { debugSelfChecks } from '@/features/tests/debugTest';
import { runBindingParserSelfChecks } from './checks/bindingErrors/selfChecks';
import { runHotReloadSelfChecks } from './checks/hotreload/selfChecks';
import { runMvvmSelfChecks } from './checks/mvvm/selfChecks';
import { runPostfixSelfTests } from './checks/postfix/selfTests';
import { runSidebarChecks } from './checks/sidebar/sidebarChecks';
import { runGitSelfTests } from './checks/git/selfTests';
import { runPureSelfTests } from './checks/dotnet/selfTests';
import { runNamespaceTests, runTemplateTests } from './checks/project/selfTests';
import { runParserTests } from './checks/project/selfTestsParse';
import { runAllSelfTests } from './checks/lsp/selfTests';

/** The suites report in slightly different shapes; reduce each to the list of failures. */
function failures(result: unknown): unknown[] {
  if (Array.isArray(result)) {
    return result.filter((row) => typeof row === 'object' && row !== null && (('ok' in row && !row.ok) || ('pass' in row && !row.pass) || ('passed' in row && !row.passed)) || typeof row === 'string');
  }
  const { failed } = result as { failed: unknown[] | number };
  return typeof failed === 'number' ? (failed ? [result] : []) : failed;
}

describe('logic self-checks', () => {
  it.each([
    ['generated emit plan', runEmitSelfChecks],
    ['EF parser', runEfSelfChecks],
    ['counter parser', runCounterSelfChecks],
    ['binding enable output', runEnableOutputChecks],
    ['binding error parser', runBindingParserSelfChecks],
    ['test debugger', debugSelfChecks],
    ['hot reload patterns', runHotReloadSelfChecks],
    ['MVVM refactorings', runMvvmSelfChecks],
    ['postfix templates', runPostfixSelfTests],
    ['sidebar', runSidebarChecks],
    ['git parsers and graph', runGitSelfTests],
    ['dotnet parsers and test explorer', runPureSelfTests],
    ['namespaces', runNamespaceTests],
    ['templates', runTemplateTests],
    ['project parsers', runParserTests],
    ['JSON-RPC, positions, workspace edits', async () => (await runAllSelfTests()).flatMap((group) => group.results)],
  ] as [string, () => unknown][])('%s', async (_name, run) => {
    expect(failures(await run())).toEqual([]);
  });
});
