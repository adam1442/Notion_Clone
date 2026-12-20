import { create } from 'zustand';
import { platform } from '@/app/services';
import { readText } from '@/platform/fsUtils';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { BuildService } from '../build/buildService';
import { dotnetCommands } from '../dotnet/commands';
import { DotnetService } from '../dotnet/service';
import type { TaskHandle } from '../dotnet/taskRunner';
import { parseTrx, type TrxTest } from './trx';

/** Legacy shape of this orphaned service: a TRX test keyed by `name` (= TRX `id`). */
type TestResult = TrxTest & { name: string };

interface TestsState {
  running: boolean;
  discovering: boolean;
  /** Fully-qualified names found by `dotnet test --list-tests`. */
  discovered: string[];
  /** Latest result per test name (kept across partial runs). */
  results: Record<string, TestResult>;
  lastRunAt?: number;
  log: string[];
  task?: TaskHandle;
}
export const useTests = create<TestsState>(() => ({ running: false, discovering: false, discovered: [], results: {}, log: [] }));

/** Parses the output of `dotnet test --list-tests` (names are indented below “The following Tests are available:”). */
export function parseListTests(lines: readonly string[]): string[] {
  const out: string[] = [];
  let on = false;
  for (const raw of lines) {
    if (/The following Tests are available/i.test(raw)) { on = true; continue; }
    if (!on) continue;
    if (/^\s{2,}\S/.test(raw)) out.push(raw.trim());
    else if (raw.trim() && out.length) break;
  }
  return [...new Set(out)];
}

/** `--filter` expression for exact test names (parameterised cases fall back to a prefix match). */
export function buildFilter(names: readonly string[]): string {
  return names.map((n) => (n.includes('(') ? `FullyQualifiedName~${n.slice(0, n.indexOf('('))}` : `FullyQualifiedName=${n}`)).join('|');
}

const noTarget = (): void => { notify({ kind: 'warning', title: 'Nothing to test', message: 'Open a solution or project first.', timeoutMs: 2500 }); };

export async function discoverTests(): Promise<void> {
  const target = BuildService.solutionTarget();
  if (!target) return noTarget();
  if (useTests.getState().discovering || useTests.getState().running) return;
  useTests.setState({ discovering: true });
  const task = await DotnetService.exec(dotnetCommands.listTests(target, DotnetService.flags()), { cwd: dirname(target), label: 'dotnet test --list-tests', kind: 'test', maxLines: 20000 });
  useTests.setState({ task });
  const r = await task.done;
  const names = parseListTests(task.ring.lines());
  useTests.setState({ discovering: false, task: undefined, discovered: names, log: task.ring.lines().slice(-200) });
  if (!names.length && !r.cancelled) notify({ kind: 'info', title: 'No tests discovered', message: 'The build may have failed or the solution has no test project.', timeoutMs: 3500 });
}

/** Runs all tests, or only `names` (per-test run / re-run failed). */
export async function runTests(names?: readonly string[]): Promise<void> {
  const target = BuildService.solutionTarget();
  if (!target) return noTarget();
  if (useTests.getState().running) return;
  const dir = join(dirname(target), 'TestResults');
  useTests.setState((s) => ({ running: true, log: [], results: names ? s.results : {} }));
  const filter = names?.length ? buildFilter(names) : undefined;
  const task = await DotnetService.exec(dotnetCommands.test(target, DotnetService.flags(), { trxFile: 'kekenik.trx', resultsDir: dir, filter }), { cwd: dirname(target), label: filter ? 'dotnet test (selected)' : 'dotnet test', kind: 'test', maxLines: 5000 });
  useTests.setState({ task });
  const r = await task.done;
  let parsed: TestResult[] = [];
  try {
    parsed = parseTrx(await readText(platform().fs, join(dir, 'kekenik.trx'))).map((t) => ({ ...t, name: t.id }));
  } catch { /* no TRX (build failed / cancelled / nothing matched) */ }
  useTests.setState((s) => {
    const results = { ...s.results };
    for (const t of parsed) results[t.name] = t;
    const discovered = new Set(s.discovered);
    for (const t of parsed) discovered.add(t.name);
    return { running: false, results, discovered: [...discovered], lastRunAt: Date.now(), log: task.ring.lines().slice(-200), task: undefined };
  });
  if (!parsed.length && !r.cancelled) notify({ kind: 'error', title: 'dotnet test produced no results', message: 'See the Output below / Build window.', timeoutMs: 4000 });
}

export async function rerunFailed(): Promise<void> {
  const failed = Object.values(useTests.getState().results).filter((t) => t.outcome === 'failed').map((t) => t.name);
  if (!failed.length) return void notify({ kind: 'info', title: 'No failed tests', message: 'Run the tests first.', timeoutMs: 2500 });
  await runTests(failed);
}
