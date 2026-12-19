import { create } from 'zustand';
import { docEvents } from '@/features/editor/service/documents';
import { getEditorSettings } from '@/features/editor/editorSettings';
import { dirtyPaths, saveDoc, saveEvents } from '@/features/editor/service/saveService';
import { getSetting } from '@/features/settings/api';
import { useDebug } from '@/features/debug/state';
import { dirname, isUnder } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { clearBuildMarkers, setBuildMarkers } from '../build/buildMarkers';
import { BuildAccumulator } from '../build/msbuildParser';
import { useBuild } from '../build/buildStore';
import { classifyWatchLine, RELEVANT_FILE, stripWatchPrefix, XAML_FILE, xamlAction, type HrState, type XamlBehavior } from './patterns';

export interface HrSession {
  runId: string;
  configId: string;
  projectDir: string;
  state: HrState;
  note?: string;
  /** Number of hot-reload applications reported. */
  applied: number;
  startedAt: number;
  /** dotnet watch is waiting for an answer on stdin (rude edit, interactive mode). */
  prompt: boolean;
  autoRestart: boolean;
  hotReload: boolean;
  /** Learned at runtime: did dotnet watch itself react to a XAML save? */
  xamlSeen?: 'watch' | 'none';
  /** A XAML file changed and a rebuild is waiting for the user (rebuildOnDemand). */
  xamlPending?: string;
  errors: number;
}

interface Store {
  sessions: Record<string, HrSession>;
}
export const useHotReload = create<Store>(() => ({ sessions: {} }));

const accs = new Map<string, BuildAccumulator>();
const xamlTimers = new Map<string, ReturnType<typeof setTimeout>>();
const writers = new Map<string, (data: string) => Promise<void>>();
let publishedDiagnostics = false;
let offWatchers: (() => void) | undefined;
let autosaveTimer: ReturnType<typeof setTimeout> | undefined;

const patch = (id: string, p: Partial<HrSession>): void =>
  useHotReload.setState((s) => (s.sessions[id] ? { sessions: { ...s.sessions, [id]: { ...s.sessions[id], ...p } } } : s));
const get = (id: string): HrSession | undefined => useHotReload.getState().sessions[id];
const isLive = (s: HrSession): boolean => s.state !== 'stopped';
const liveSessions = (): HrSession[] => Object.values(useHotReload.getState().sessions).filter(isLive);

/** Why Hot Reload cannot start right now (null = fine). */
export function unavailableReason(): string | null {
  if (!getSetting<boolean>('hotReload.enabled')) return 'Hot Reload run mode is turned off in Settings ▸ Build, Execution, Deployment ▸ Hot Reload.';
  if (useDebug.getState().status !== 'idle') return 'Hot Reload is not available while a debug session is active (netcoredbg does not provide it). Stop debugging and use “Run with Hot Reload” instead.';
  return null;
}

function publishDiagnostics(runId: string): void {
  const acc = accs.get(runId);
  if (!acc) return;
  const summary = acc.snapshot();
  if (summary.errorCount === 0 && !publishedDiagnostics) return;
  publishedDiagnostics = summary.errorCount > 0 || summary.warningCount > 0;
  useBuild.setState((s) => ({ status: summary.errorCount ? 'failed' : 'succeeded', title: 'Hot Reload (dotnet watch)', summary, rawVersion: s.rawVersion + 1, cursor: -1 }));
  if (summary.errorCount || summary.warningCount) setBuildMarkers(summary.diagnostics);
  else clearBuildMarkers();
}

function cancelXaml(runId: string): void {
  const t = xamlTimers.get(runId);
  if (t) clearTimeout(t);
  xamlTimers.delete(runId);
}

export const HotReload = {
  begin(o: { runId: string; configId: string; projectDir: string; autoRestart: boolean; hotReload: boolean; write?: (data: string) => Promise<void> }): void {
    useHotReload.setState((s) => ({
      sessions: { ...s.sessions, [o.runId]: { runId: o.runId, configId: o.configId, projectDir: o.projectDir, state: 'starting', applied: 0, startedAt: Date.now(), prompt: false, autoRestart: o.autoRestart, hotReload: o.hotReload, errors: 0 } },
    }));
    accs.set(o.runId, new BuildAccumulator());
    if (o.write) writers.set(o.runId, o.write);
    ensureWatchers();
  },

  setWriter(runId: string, write: (data: string) => Promise<void>): void {
    writers.set(runId, write);
  },

  end(runId: string, exitCode: number | null): void {
    cancelXaml(runId);
    writers.delete(runId);
    patch(runId, { state: 'stopped', prompt: false, note: exitCode === 0 || exitCode === null ? 'Stopped' : `Exited with code ${exitCode}` });
    if (liveSessions().length === 0) releaseWatchers();
  },

  /** Feeds one output line of a watch session through the (replaceable) pattern table. */
  onLine(runId: string, line: string): void {
    const cur = get(runId);
    if (!cur) return;
    const hit = classifyWatchLine(line);
    if (!hit) return;
    const r = hit.rule;
    if (r.id === 'building') {
      accs.set(runId, new BuildAccumulator());
    } else if (r.id === 'compileError') {
      accs.get(runId)?.feed(stripWatchPrefix(line));
    }
    if (r.reaction && xamlTimers.has(runId)) {
      cancelXaml(runId);
      patch(runId, { xamlSeen: 'watch' });
    }
    if (r.id === 'fileChanged' && hit.file && XAML_FILE.test(hit.file)) patch(runId, { xamlSeen: 'watch' });
    if (r.id === 'hotReloadEnabled') return;
    let state: HrState | undefined = r.state;
    let note = r.note;
    if (r.rude && cur.autoRestart && !r.prompt) {
      state = 'building';
      note = 'Rude edit — restarting automatically';
    }
    if (r.id === 'compileError') patch(runId, { errors: cur.errors + 1 });
    if (!state) return;
    // Do not let a late “Started”/“building” echo hide an error that is still current.
    if (cur.state === 'error' && (r.id === 'building' || r.id === 'fileChanged')) {
      patch(runId, { state, note, errors: 0, prompt: false });
    } else {
      patch(runId, { state, note, prompt: !!r.prompt, applied: cur.applied + (r.applied ? 1 : 0), xamlPending: r.applied || r.id === 'started' ? undefined : cur.xamlPending });
    }
    if (state === 'error' || state === 'waiting' || state === 'ready') publishDiagnostics(runId);
  },

  /** Rude-edit prompt answer (interactive mode only). `restart` = y, otherwise n (keep running with the old code). */
  async answer(runId: string, restart: boolean): Promise<void> {
    const w = writers.get(runId);
    if (!w) return;
    await w(restart ? 'y\n' : 'n\n');
    patch(runId, { prompt: false, state: restart ? 'building' : 'ready', note: restart ? 'Restarting' : 'Kept running without the changes — restart when ready' });
  },

  /** Kill the whole tree and start the same configuration again (a full rebuild). */
  async restart(runId?: string): Promise<void> {
    const id = runId ?? liveSessions()[0]?.runId;
    if (!id) return;
    cancelXaml(id);
    const { RunService } = await import('../run/runService');
    await RunService.rerun(id);
  },

  /** “Apply Hot Reload Changes”: saves modified project files (only files that are dirty) so dotnet watch sees them. */
  async apply(silent = false): Promise<number> {
    const targets = dirtyPaths().filter((p) => RELEVANT_FILE.test(p) && inLiveProject(p));
    for (const p of targets) await saveDoc(p);
    if (!silent) notify({ kind: targets.length ? 'success' : 'info', title: targets.length ? `Saved ${targets.length} file(s) — dotnet watch will apply them` : 'No modified project files to apply', timeoutMs: 2500 });
    return targets.length;
  },

  /** Rebuild & restart after XAML edits (rebuildOnDemand). */
  async rebuildNow(runId: string): Promise<void> {
    await HotReload.apply(true);
    await HotReload.restart(runId);
  },

  live: liveSessions,
};

function inLiveProject(path: string): boolean {
  return liveSessions().some((s) => isUnder(s.projectDir, path) || isUnder(dirname(s.projectDir), path));
}

function onSaved(path: string): void {
  if (!XAML_FILE.test(path)) return;
  const behavior = getSetting<XamlBehavior>('hotReload.xamlChangeBehavior');
  for (const s of liveSessions()) {
    if (!isUnder(s.projectDir, path) || s.state === 'building' || s.state === 'starting') continue;
    if (behavior === 'ignore') continue;
    cancelXaml(s.runId);
    // Detect at runtime whether dotnet watch reacts to XAML; only act when it stays silent.
    const t = setTimeout(() => {
      xamlTimers.delete(s.runId);
      const live = get(s.runId);
      if (!live || !isLive(live)) return;
      const act = xamlAction(behavior, live.xamlSeen === 'watch');
      if (live.xamlSeen !== 'watch') patch(s.runId, { xamlSeen: 'none' });
      if (act === 'restart') {
        patch(s.runId, { note: 'XAML changed — restarting' });
        void HotReload.restart(s.runId);
      } else if (act === 'offer') {
        patch(s.runId, { state: 'needsRestart', note: 'XAML changed — rebuild to apply', xamlPending: path });
      }
    }, getSetting<number>('hotReload.xamlDetectMs'));
    xamlTimers.set(s.runId, t);
  }
}

function ensureWatchers(): void {
  if (offWatchers) return;
  const a = saveEvents.afterSave.event((e) => onSaved(e.path));
  const b = docEvents.contentChanged.event((doc) => {
    if (getSetting<string>('hotReload.saveTrigger') !== 'autosaveAfterDelay' || !RELEVANT_FILE.test(doc.path) || !inLiveProject(doc.path)) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => void HotReload.apply(true), getEditorSettings().autosaveDelay * 1000);
  });
  offWatchers = () => {
    a();
    b();
  };
}

function releaseWatchers(): void {
  clearTimeout(autosaveTimer);
  offWatchers?.();
  offWatchers = undefined;
}

export const summaryLabel = (s: HrSession | undefined): string => (s ? s.state : 'idle');
