import { platform } from '@/app/services';
import { DotnetService } from '@/features/dotnet/service';
import { getSetting } from '@/features/settings/api';
import { dirname } from '@/platform/path';
import type { ProcessHandle } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { saveCached, useDeps, type CheckKind } from './depStore';
import { explainFailure, extractJson, parsePackageList } from './dotnetList';

const MAX_OUTPUT = 8 * 1024 * 1024;
let current: { handle: ProcessHandle | null; cancelled: boolean } | null = null;

export function flagsFor(kind: CheckKind, transitive: boolean): string[] {
  switch (kind) {
    case 'outdated': return ['--outdated', ...(transitive ? ['--include-transitive'] : [])];
    case 'vulnerable': return ['--vulnerable', '--include-transitive'];
    case 'deprecated': return ['--deprecated', ...(transitive ? ['--include-transitive'] : [])];
    default: return transitive ? ['--include-transitive'] : [];
  }
}

export const cancelCheck = (): void => {
  if (!current) return;
  current.cancelled = true;
  void current.handle?.kill(true);
};

/**
 * Runs one `dotnet list package` query in the background (manual only: needs restore + network). Output is capped at 8 MB,
 * the process tree is killed on cancel / timeout, and the parsed result is cached per solution with a timestamp.
 */
export async function runCheck(kind: CheckKind, target: string, solutionKey: string, transitive = false): Promise<void> {
  const deps = useDeps.getState();
  if (deps.running) return void notify({ kind: 'info', title: 'Dependencies', message: 'Another check is still running.' });
  deps.setRunning(kind);
  deps.clearLog();
  const state = { handle: null as ProcessHandle | null, cancelled: false };
  current = state;
  const args = ['list', target, 'package', ...flagsFor(kind, transitive), '--format', 'json'];
  deps.addLog(`> dotnet ${args.join(' ')}`);
  let out = '';
  let err = '';
  let truncated = false;
  let timedOut = false;
  const dec = new TextDecoder('utf-8');
  const timeout = getSetting<number>('dependencies.timeoutSec') * 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const h = await platform().process.spawn({
      command: await DotnetService.dotnetPath(), args, cwd: dirname(target), killTreeOnExit: true,
      env: { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1', MSBUILDTERMINALLOGGER: 'off' },
    });
    state.handle = h;
    timer = setTimeout(() => { timedOut = true; void h.kill(true); }, timeout);
    h.onStdout((c) => {
      if (out.length > MAX_OUTPUT) { truncated = true; void h.kill(true); return; }
      out += dec.decode(c, { stream: true });
    });
    h.onStderr((c) => { if (err.length < 200_000) err += dec.decode(c, { stream: true }); });
    const code = await h.exited;
    const parsed = parsePackageList(out);
    let error: string | undefined;
    if (state.cancelled) error = 'Cancelled.';
    else if (timedOut) error = `Timed out after ${Math.round(timeout / 1000)} s (slow network?).`;
    else if (truncated) error = 'The output was larger than 8 MB and was cut off.';
    else if (!extractJson(out)) error = explainFailure(`${out}\n${err}`);
    else if (parsed.problems.length && !parsed.entries.length) error = explainFailure(parsed.problems.join('\n'));
    else if (code !== 0 && !parsed.entries.length && parsed.problems.length) error = explainFailure(parsed.problems.join('\n'));
    deps.addLog(error ? `✗ ${error}` : `✓ ${parsed.entries.length} entries${parsed.problems.length ? `, ${parsed.problems.length} problem(s)` : ''}`);
    if (!state.cancelled) {
      useDeps.getState().set({ kind, at: Date.now(), entries: error ? [] : parsed.entries, problems: parsed.problems, error, target });
      await saveCached(solutionKey);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    deps.addLog(`✗ ${msg}`);
    useDeps.getState().set({ kind, at: Date.now(), entries: [], problems: [], error: /ENOENT|not found|spawn/i.test(msg) ? 'The dotnet CLI was not found. Set its path in Settings ▸ Build ▸ dotnet.' : msg, target });
  } finally {
    clearTimeout(timer);
    current = null;
    useDeps.getState().setRunning(null);
  }
}
