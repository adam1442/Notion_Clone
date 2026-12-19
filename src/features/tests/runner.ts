import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { readText } from '@/platform/fsUtils';
import { join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { BuildService } from '@/features/build/buildService';
import { dotnetCommands } from '@/features/dotnet/commands';
import { DotnetService } from '@/features/dotnet/service';
import type { TaskHandle } from '@/features/dotnet/taskRunner';
import { parseEnvLines } from '@/features/dotnet/toolSettings';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from '@/features/resources/powerSave';
import { attachDebugger, debugSupport, endAttachedSession, parseHostPid } from './debugTest';
import { baseName } from './filter';
import { tfmOf } from './discovery';
import { pruneRuns, runsDir, scheduleSave } from './resultsStore';
import { patchProject, pushOutput, useTests, type ActiveRun, type QueuedRun } from './store';
import { parseTrx, type TrxTest } from './trx';
import type { ProjectTests, RunScope, TestEntry, TestResult } from './types';

const log = createLogger('tests');
const LIVE = /^\s*(Passed|Failed|Skipped)\s+(\S.*?)(?:\s+\[[^\]]*\])?\s*$/;
const norm = (s: string): string => s.replace(/\+/g, '.');

let current: TaskHandle | null = null;
let pumping = false;
let cancelled = false;

/** Maps a result/live name to a tree entry: exact id → unique `.name` suffix → unique bare method name. */
export function findEntry(p: ProjectTests, id: string, display = ''): TestEntry | undefined {
  const b = baseName(id);
  const n = norm(b);
  const exact = p.entries.find((e) => e.id === b || norm(e.id) === n);
  if (exact) return exact;
  const suffix = p.entries.filter((e) => norm(e.id).endsWith(`.${n}`) || n.endsWith(`.${norm(e.id)}`));
  if (suffix.length === 1) return suffix[0];
  const short = baseName(display || id).split('.').pop() ?? '';
  const byName = p.entries.filter((e) => e.name === short);
  return byName.length === 1 ? byName[0] : undefined;
}

export const isBusy = (): boolean => !!useTests.getState().active || useTests.getState().queue.length > 0;

export function enqueue(scopes: RunScope[], debug = false, opts: { noBuild?: boolean; remember?: boolean } = {}): void {
  const list = scopes.filter((s) => useTests.getState().projects[s.project]);
  if (!list.length) {
    notify({ kind: 'info', title: 'No tests to run', message: 'No tests match. Run Discover Tests, or open a solution with a test project.', timeoutMs: 3500 });
    return;
  }
  if (debug) {
    const d = debugSupport();
    if (!d.ok) return void notify({ kind: 'warning', title: 'Debug Test unavailable', message: d.reason, timeoutMs: 5000 });
    list.splice(1); // one test host at a time under the debugger
  }
  if (opts.remember !== false) useTests.setState((s) => ({ lastScopes: [{ scopes: list, debug }, ...s.lastScopes].slice(0, 5) }));
  useTests.setState((s) => ({ queue: [...s.queue, ...list.map((scope): QueuedRun => ({ scope, debug, noBuild: opts.noBuild }))] }));
  if (getSetting<boolean>('tests.autoOpenWindow')) useLayout.getState().showToolWindow('tests');
  void pump();
}

export function cancelRun(): void {
  cancelled = true;
  useTests.setState({ queue: [] });
  void current?.cancel();
  if (useTests.getState().active?.phase === 'building') void BuildService.stop();
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const job = useTests.getState().queue[0];
      if (!job) break;
      useTests.setState((s) => ({ queue: s.queue.slice(1) }));
      cancelled = false;
      try {
        await execute(job);
      } catch (err) {
        log.error('test run failed', err);
        notify({ kind: 'error', title: 'Test run failed', message: err instanceof Error ? err.message : String(err) });
      }
      useTests.setState({ active: undefined });
    }
  } finally {
    pumping = false;
  }
}

const setActive = (patch: Partial<ActiveRun>): void => useTests.setState((s) => (s.active ? { active: { ...s.active, ...patch } } : s));

async function execute(job: QueuedRun): Promise<void> {
  const { scope, debug } = job;
  const p = useTests.getState().projects[scope.project];
  if (!p) return;
  const idset = new Set(scope.ids);
  const targets = p.entries.filter((e) => scope.ids.length === 0 || idset.has(e.key));
  const buildFirst = !job.noBuild && getSetting<boolean>('tests.buildBeforeRun') && !getSetting<boolean>('tests.noBuild');
  const tfm = tfmOf(p.path);
  useTests.setState({ active: { project: p.path, label: scope.label, phase: buildFirst ? 'building' : 'running', debug, startedAt: Date.now(), passed: 0, failed: 0, skipped: 0, expected: targets.length }, output: [], outputTitle: `${p.name} — ${scope.label}` });

  if (buildFirst) {
    const b = await BuildService.run({ kind: 'build', scope: 'project', target: p.path, title: `Build ${p.name}`, configuration: 'Debug', framework: tfm });
    if (!b.ok || cancelled) {
      if (!b.cancelled && !cancelled) pushOutput([`Build of ${p.name} failed — tests were not run. See the Build window.`]);
      return;
    }
  }

  const prev: Record<string, TestResult | undefined> = {};
  const marked: Record<string, TestResult> = {};
  const now = Date.now();
  for (const e of targets) {
    prev[e.key] = useTests.getState().results[e.key];
    marked[e.key] = { outcome: 'running', durationMs: 0, at: now };
  }
  useTests.setState((s) => ({ results: { ...s.results, ...marked } }));

  const dir = await runsDir(p.path);
  await pruneRuns(p.path);
  const trxFile = `run-${Date.now().toString(36)}.trx`;
  const cmd = dotnetCommands.test(p.path, DotnetService.flags(), { configuration: 'Debug', framework: tfm, noBuild: true, filter: scope.filter, trxFile, resultsDir: dir });
  cmd.args.splice(cmd.args.length, 0, '--logger', 'console;verbosity=normal');
  const rs = getSetting<string>('tests.runSettingsFile').trim();
  if (rs) cmd.args.push('--settings', rs);
  const cpu = getSetting<number>('tests.maxCpuCount');
  if (cpu > 0) cmd.args.push('--', `RunConfiguration.MaxCpuCount=${cpu}`);
  const env = { ...cmd.env, ...parseEnvLines(getSetting<string>('tests.env')) };
  if (debug) env.VSTEST_HOST_DEBUG = '1';
  setActive({ phase: debug ? 'waitingDebugger' : 'running', startedAt: Date.now() });

  // Live output → bounded buffer (flushed every 150 ms), live per-test outcomes.
  let buf: string[] = [`> dotnet ${cmd.args.join(' ')}`];
  let live: Record<string, TestResult> = {};
  let counts = { passed: 0, failed: 0, skipped: 0 };
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    timer = null;
    if (buf.length) pushOutput(buf);
    buf = [];
    if (Object.keys(live).length) useTests.setState((s) => ({ results: { ...s.results, ...live } }));
    live = {};
    setActive({ ...counts });
  };
  const sched = (): void => { timer ??= setTimeout(flush, isPowerSave() ? 400 : 150); };
  let attached = false;
  let hostTimer: ReturnType<typeof setTimeout> | null = null;
  const onLine = (line: string): void => {
    buf.push(line);
    if (debug && !attached) {
      const pid = parseHostPid(line);
      if (pid) {
        attached = true;
        if (hostTimer) clearTimeout(hostTimer);
        setActive({ phase: 'debugging' });
        void attachDebugger(pid).then((ok) => { if (!ok) void current?.cancel(); }).catch((err) => {
          notify({ kind: 'error', title: 'Attach to test host failed', message: err instanceof Error ? err.message : String(err) });
          void current?.cancel();
        });
      }
    }
    const m = LIVE.exec(line);
    if (m) {
      const kind = m[1] === 'Passed' ? 'passed' : m[1] === 'Failed' ? 'failed' : 'skipped';
      counts = { ...counts, [kind]: counts[kind] + 1 };
      const e = findEntry(useTests.getState().projects[p.path] ?? p, m[2]);
      const isRow = m[2].includes('(') && baseName(m[2]) !== m[2];
      if (e && !isRow) live[e.key] = { outcome: kind, durationMs: 0, at: Date.now() };
    }
    sched();
  };

  const task = await DotnetService.exec({ ...cmd, env }, { cwd: p.dir, label: `dotnet test (${p.name})`, kind: 'test', maxLines: 6000, onLine });
  current = task;
  if (cancelled) void task.cancel();
  if (debug) {
    const secs = Math.max(10, getSetting<number>('tests.debugTimeoutSec'));
    hostTimer = setTimeout(() => {
      if (attached) return;
      notify({ kind: 'error', title: 'Debug Test timed out', message: `No “Process Id” line from the test host within ${secs} s — the run was cancelled and the host killed. Check the Output tab.`, timeoutMs: 8000 });
      void task.cancel();
    }, secs * 1000);
  }
  const r = await task.done;
  current = null;
  if (hostTimer) clearTimeout(hostTimer);
  if (timer) clearTimeout(timer);
  flush();
  if (debug) void endAttachedSession();

  let trx: TrxTest[] = [];
  try {
    const path = join(dir, trxFile);
    if (await platform().fs.stat(path)) trx = parseTrx(await readText(platform().fs, path));
  } catch (err) {
    log.warn('TRX not parsed', err);
  }

  const patch: Record<string, TestResult> = {};
  const extra: TestEntry[] = [];
  let proj = useTests.getState().projects[p.path] ?? p;
  const stamp = Date.now();
  for (const t of trx) {
    let e = findEntry({ ...proj, entries: [...proj.entries, ...extra] }, t.id, t.display);
    if (!e) {
      const id = baseName(t.id);
      const dot = id.lastIndexOf('.');
      const cls = dot > 0 ? id.slice(0, dot) : '(unknown class)';
      e = { key: `${p.path}::${id}`, id, project: p.path, ns: cls.includes('.') ? cls.slice(0, cls.lastIndexOf('.')) : '', cls, name: dot > 0 ? id.slice(dot + 1) : id, framework: p.frameworks[0] ?? 'xunit', theory: !!t.rows, skip: false, source: 'real' };
      extra.push(e);
    }
    patch[e.key] = { outcome: t.outcome, durationMs: t.durationMs, message: t.message, stack: t.stack, stdout: t.stdout, rows: t.rows, at: stamp };
  }
  if (extra.length) {
    patchProject(p.path, (x) => ({ ...x, entries: [...x.entries, ...extra] }));
    proj = useTests.getState().projects[p.path] ?? proj;
  }
  // Tests that were marked running but produced no result: restore the previous state (cancelled / not run / filtered out).
  useTests.setState((s) => {
    const results = { ...s.results, ...patch };
    for (const k of Object.keys(marked)) {
      if (!patch[k] && results[k]?.outcome === 'running') {
        const old = prev[k];
        if (old) results[k] = old;
        else delete results[k];
      }
    }
    return { results, lastRunAt: Date.now() };
  });
  scheduleSave(p.path);

  const vals = Object.values(patch);
  const failed = vals.filter((v) => v.outcome === 'failed').length;
  const passed = vals.filter((v) => v.outcome === 'passed').length;
  const skipped = vals.filter((v) => v.outcome === 'skipped').length;
  if (r.cancelled || cancelled) return void notify({ kind: 'info', title: 'Test run cancelled', message: `${p.name}: ${vals.length} result(s) received.`, timeoutMs: 2500 });
  if (!vals.length) {
    const msg = r.error ?? (scope.filter ? 'No test matched the filter (or the test host crashed). See the Output tab.' : 'No results were produced. See the Output tab.');
    return void notify({ kind: 'error', title: `${p.name}: no test results`, message: msg, timeoutMs: 6000, actions: [{ label: 'Show output', run: () => useLayout.getState().showToolWindow('tests') }] });
  }
  if (failed && getSetting<boolean>('tests.showOutputOnFailure')) {
    const first = Object.entries(patch).find(([, v]) => v.outcome === 'failed');
    if (first) useTests.setState({ selected: `t:${first[0]}` });
  }
  const secs = ((Date.now() - useTests.getState().lastRunAt!) / 1000).toFixed(1);
  void secs;
  notify({
    kind: failed ? 'error' : 'success',
    title: failed ? `${failed} test(s) failed` : 'All tests passed',
    message: `${p.name}: ${passed} passed, ${failed} failed, ${skipped} skipped`,
    timeoutMs: failed ? 6000 : 3000,
    actions: [{ label: 'Show', run: () => useLayout.getState().showToolWindow('tests') }],
  });
}
