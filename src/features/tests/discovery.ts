import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { BuildService } from '@/features/build/buildService';
import { dotnetCommands } from '@/features/dotnet/commands';
import { DotnetService } from '@/features/dotnet/service';
import type { TaskHandle } from '@/features/dotnet/taskRunner';
import { useProjects } from '@/features/project/projectStore';
import { getSetting } from '@/features/settings/api';
import { join } from '@/platform/path';
import { mergeListed, parseListTests } from './listTests';
import { cachedList, restoreResults, saveNow } from './resultsStore';
import { buildOutputDir, emptyProject, scanProject, testProjectsOfWorkspace } from './staticDiscovery';
import { patchProject, pushOutput, useTests } from './store';

let epoch = 0;
let running = false;
let realTask: TaskHandle | null = null;

/** Picks the TFM used for `-f`: the user's choice, else the last (usually newest) of a multi-targeted project. */
export function tfmOf(project: string): string | undefined {
  const s = useTests.getState();
  const p = s.projects[project];
  if (!p || p.tfms.length < 2) return undefined;
  const chosen = s.tfm[project];
  return chosen && p.tfms.includes(chosen) ? chosen : p.tfms[p.tfms.length - 1];
}

/** Static (instant) discovery of every test project. Idempotent; `force` rescans. */
export async function discoverStatic(force = false): Promise<void> {
  if (running && !force) return;
  running = true;
  const my = ++epoch;
  try {
    const models = testProjectsOfWorkspace();
    const keep = new Set(models.map((m) => m.path));
    useTests.setState((s) => ({ projects: Object.fromEntries(Object.entries(s.projects).filter(([k]) => keep.has(k))) }));
    for (const m of models) {
      if (my !== epoch) return;
      if (!force && useTests.getState().projects[m.path]?.staticAt) continue;
      useTests.setState((s) => ({ busy: { ...s.busy, [m.path]: 'static' }, projects: s.projects[m.path] ? s.projects : { ...s.projects, [m.path]: emptyProject(m) } }));
      const scanned = await scanProject(m, () => my !== epoch);
      if (my !== epoch) return;
      // Keep reconciled (real) info when only the static part is refreshed.
      const prev = useTests.getState().projects[m.path];
      useTests.setState((s) => ({ projects: { ...s.projects, [m.path]: prev?.realAt ? { ...scanned, realAt: prev.realAt } : scanned } }));
      await restoreResults(m.path);
      useTests.setState((s) => {
        const { [m.path]: _done, ...rest } = s.busy;
        return { busy: rest };
      });
    }
  } finally {
    running = false;
  }
}

/** Re-runs static discovery whenever the project models change (cheap: only projects without entries are scanned). */
export function watchProjects(): () => void {
  void discoverStatic();
  let last = useProjects.getState().version;
  return useProjects.subscribe((s) => {
    if (s.version === last) return;
    last = s.version;
    if (s.refs.length === 0) {
      epoch++;
      useTests.setState({ projects: {}, results: {} });
    } else void discoverStatic();
  });
}

async function newestDll(project: string): Promise<{ stamp: string } | null> {
  const p = useTests.getState().projects[project];
  if (!p) return null;
  let best = 0;
  for (const dir of buildOutputDir(p, tfmOf(project))) {
    const st = await platform().fs.stat(join(dir, `${p.assembly}.dll`)).catch(() => null);
    if (st && st.mtimeMs > best) best = st.mtimeMs;
  }
  return best ? { stamp: String(Math.round(best)) } : null;
}

/** Real discovery: `dotnet test --no-build --list-tests` (cached per project + build timestamp), merged with the static tree. */
export async function discoverReal(project: string, opts: { forceList?: boolean } = {}): Promise<boolean> {
  const p = useTests.getState().projects[project];
  if (!p || useTests.getState().busy[project]) return false;
  useTests.setState((s) => ({ busy: { ...s.busy, [project]: 'real' } }));
  const done = (): void => useTests.setState((s) => {
    const { [project]: _x, ...rest } = s.busy;
    return { busy: rest };
  });
  try {
    let dll = await newestDll(project);
    if (!dll && getSetting<boolean>('tests.buildBeforeRun') && !getSetting<boolean>('tests.noBuild')) {
      const b = await BuildService.run({ kind: 'build', scope: 'project', target: project, title: `Build ${p.name}`, configuration: 'Debug', framework: tfmOf(project) });
      if (!b.ok) return false;
      dll = await newestDll(project);
    }
    let names = !opts.forceList && dll ? await cachedList(project, dll.stamp) : null;
    if (!names) {
      const cmd = dotnetCommands.listTests(project, DotnetService.flags(), { configuration: 'Debug', framework: tfmOf(project) });
      cmd.args.splice(2, 0, '--no-build');
      realTask = await DotnetService.exec(cmd, { cwd: p.dir, label: `dotnet test --list-tests (${p.name})`, kind: 'test', maxLines: 20000 });
      const r = await realTask.done;
      const lines = realTask.ring.lines();
      realTask = null;
      if (r.cancelled) return false;
      const parsed = parseListTests(lines);
      names = parsed.names;
      if (!names.length) {
        pushOutput([`> dotnet test --list-tests (${p.name})`, ...lines.slice(-40)]);
        patchProject(project, (x) => ({ ...x, realAt: Date.now(), realError: 'The test host listed no tests (build failed or no tests).' }));
        notify({ kind: 'warning', title: 'No tests listed', message: `${p.name}: build the project first, or see the Output tab.`, timeoutMs: 4000 });
        return false;
      }
      if (parsed.fallback) pushOutput(['(!) Test list parsed with the fallback heuristic: header line not recognised.']);
      if (dll) await saveNow(project, { stamp: dll.stamp, names });
    }
    patchProject(project, (x) => mergeListed(x, names as string[]));
    return true;
  } finally {
    done();
  }
}

export const cancelDiscovery = (): void => void realTask?.cancel();

export async function discoverAll(): Promise<void> {
  await discoverStatic(true);
  for (const m of Object.keys(useTests.getState().projects)) await discoverReal(m);
}
