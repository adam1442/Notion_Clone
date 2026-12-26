import { platform } from '@/app/services';
import { dirname } from '@/platform/path';
import { BuildService } from '@/features/build/buildService';
import { DotnetService } from '@/features/dotnet/service';
import { modelFor, reloadProject } from '@/features/project/projectStore';
import { isActiveStatus, startCustomRun, useRuns } from '@/features/run/runService';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { getSetting } from '@/features/settings/api';
import { profilerHost, ProfilerError } from '../host/client';
import type { Session } from '../host/protocol';
import type { LowMemorySetting } from '../model/lowMemory';
import { DEFAULT_OPTIONS, presetById, type PresetId, type RecordingOptions } from '../model/presets';
import { outputDllPath, pickFramework, userAssemblies, type ProfileTarget } from '../model/targets';
import { useProfilerUi } from '../store/uiStore';
import { sessionsApi, useSessions } from '../store/sessionsStore';
import { UI } from '../strings.ui';
import { getPaths } from './paths';
import { Recorder, type RecorderDeps } from './recorder';
import { takeHeapSnapshot } from './snapshot';
import { liveFeed, useLive } from '../store/liveStore';
import { useRecording } from '../store/recordingStore';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Settings → options of the next recording (the Advanced inputs override them in the UI store). */
export function optionsFromSettings(): RecordingOptions {
  return {
    ...DEFAULT_OPTIONS,
    durationSeconds: getSetting<number>('profiler.defaultDurationSeconds') || DEFAULT_OPTIONS.durationSeconds,
    maxDurationSeconds: getSetting<number>('profiler.maxDurationSeconds') || DEFAULT_OPTIONS.maxDurationSeconds,
    bufferMB: getSetting<number>('profiler.bufferMB') || DEFAULT_OPTIONS.bufferMB,
    quotaMB: getSetting<number>('profiler.sessionQuotaMB') || DEFAULT_OPTIONS.quotaMB,
  };
}

/** Opens the Overview of a finished recording and tells the user. */
function showReady(session: Session): void {
  void sessionsApi.refresh(profilerHost, getPaths);
  useSessions.getState().select(session);
  useProfilerUi.getState().setView('overview');
  notify({ kind: 'success', title: UI.notify.doneTitle, message: UI.notify.doneMessage(session.title), timeoutMs: 8000, actions: [{ label: UI.notify.open, run: () => useLayout.getState().showToolWindow('profiler') }] });
}

const deps: RecorderDeps = {
  client: profilerHost,
  paths: getPaths,
  now: () => Date.now(),
  lowMemoryMode: () => getSetting<LowMemorySetting>('profiler.lowMemoryMode') || 'auto',
  onReady: showReady,

  async resolveProject(t, configuration) {
    const model = modelFor(t.projectPath) ?? (await reloadProject(t.projectPath));
    const framework = pickFramework(model.targetFrameworks, t.framework);
    const dll = outputDllPath(t.projectPath, model.assemblyName, configuration, framework);
    return { name: model.name || t.name, configuration, framework, dll, cwd: dirname(dll), outputDirs: [dirname(dll)], userModules: userAssemblies(model.assemblyName, model.projectRefs, t.projectPath, (p) => modelFor(p)?.assemblyName) };
  },

  async build(p) {
    const r = await BuildService.run({ kind: 'build', scope: 'project', target: p.projectPath, title: p.title, configuration: p.configuration, framework: p.framework });
    return r.ok;
  },

  async exists(path) { return (await platform().fs.stat(path)) !== null; },

  /** The built app runs as a normal Run-window session (`dotnet App.dll`, not `dotnet run`), so its output stays visible; the profiler attaches to that process. */
  async launchInRunWindow(p) {
    const command = await DotnetService.dotnetPath();
    const id = startCustomRun({ key: `profiler:${p.dll}`, title: `Profile ${p.title}`, command, args: [p.dll], cwd: p.cwd, commandLine: `dotnet "${p.dll}"`, onEnd: () => p.onExit() });
    for (let i = 0; i < 150; i++) {
      const s = useRuns.getState().sessions.find((x) => x.id === id);
      if (s?.pid) return s.pid;
      if (s && !isActiveStatus(s.status)) break;
      await wait(100);
    }
    throw new ProfilerError('E_NO_PID', UI.steps.noPid);
  },
};

export const recorder = new Recorder(deps);

/** Starts the profile flow for a target with the remembered preset/options. Safe to call from actions. */
export async function profileTarget(target: ProfileTarget, presetId?: PresetId): Promise<void> {
  const ui = useProfilerUi.getState();
  const { rememberedPreset, rememberPreset } = await import('../ide/presetMemory');
  const remembered = !presetId && target.kind === 'project' ? rememberedPreset(target.projectPath) : undefined;
  const preset = presetById(presetId ?? remembered ?? ui.preset);
  if (presetId ?? remembered) ui.setPreset((presetId ?? remembered)!);
  if (target.kind === 'project') rememberPreset(target.projectPath, preset.id as PresetId);
  useLayout.getState().showToolWindow('profiler');
  const options = { ...optionsFromSettings(), ...pickChanged(ui.options) };
  await recorder.start({ target, preset, options, configuration: ui.configuration });
}

/** The Advanced inputs are only used when the user changed them. */
function pickChanged(o: RecordingOptions): Partial<RecordingOptions> {
  const out: Partial<RecordingOptions> = {};
  for (const k of Object.keys(o) as (keyof RecordingOptions)[]) if (o[k] !== DEFAULT_OPTIONS[k]) (out as Record<string, unknown>)[k] = o[k];
  return out;
}

export async function snapshotOf(pid: number): Promise<void> {
  const rec = useRecording.getState().m;
  const info = await takeHeapSnapshot(profilerHost, await getPaths(), pid, rec.state === 'recording' ? rec.sessionId : null);
  if (info) notify({ kind: 'success', title: UI.notify.snapshotTitle, message: UI.notify.snapshotMessage, timeoutMs: 6000 });
}

/** The process a Snapshot / Mark action means: the recording's while recording, else the live target. */
export function currentPid(): number | null {
  const rec = useRecording.getState().m;
  if (rec.pid && (rec.state === 'recording' || rec.state === 'stopping')) return rec.pid;
  const live = useLive.getState();
  return live.status === 'on' ? live.pid : null;
}

/** Bookmark on the timeline: in the live chart and, while recording, on the recording's timeline. */
export function markMoment(): void {
  const rec = useRecording.getState();
  if (rec.m.state === 'recording') rec.addBookmark(rec.m.elapsedMs);
  liveFeed.mark(UI.live.mark);
}
