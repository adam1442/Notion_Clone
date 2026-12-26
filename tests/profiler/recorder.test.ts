import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfilerError } from '@/features/profiler/host/client';
import type { Session, SessionStateEvent } from '@/features/profiler/host/protocol';
import { DEFAULT_OPTIONS, presetById } from '@/features/profiler/model/presets';
import { Recorder, type RecorderDeps } from '@/features/profiler/session/recorder';
import { patchHostState } from '@/features/profiler/store/hostStore';
import { useRecording } from '@/features/profiler/store/recordingStore';
import { useProfilerStatus } from '@/features/profiler/ide/statusStore';

vi.mock('@/app/services', () => ({ platform: () => ({ system: { info: async () => ({ appDataDir: 'C:/data' }) } }) }));

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const session = (over: Partial<Session> = {}): Session => ({ sessionId: 's1', title: 'App', state: 'saved', durationMs: 5000, fileBytes: 100, lostEvents: 0, limitHit: null, target: { configuration: 'release' }, ...over } as Session);
const ENV = { ram: { totalBytes: 1, availableBytes: 1, estimate: false }, disk: null, runtimes: [], dotnetFound: true, hostArch: 'x64', warnings: [] };

function fake(handlers: Record<string, (p: never, o?: { signal?: AbortSignal }) => unknown> = {}) {
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const calls: string[] = [];
  const emit = (e: string, d: unknown): void => listeners.get(e)?.forEach((f) => f(d));
  const defaults: Record<string, (p: never, o?: { signal?: AbortSignal }) => unknown> = {
    'env.check': () => ENV,
    'session.start': () => ({ sessionId: 's1', pid: 42 }),
    'session.stop': () => { emit('session.state', { sessionId: 's1', state: 'saved', elapsedMs: 5000, fileBytes: 100, lostEvents: 0, reason: null } satisfies SessionStateEvent); return { session: session() }; },
    'session.open': () => ({ session: session() }),
    'analyze.start': () => ({ summary: session({ state: 'analyzed' }) }),
  };
  const client = {
    ensureStarted: async () => ({}) as never,
    hold: () => () => undefined,
    on: (e: string, cb: (d: unknown) => void) => { let s = listeners.get(e); if (!s) listeners.set(e, (s = new Set())); s.add(cb); return () => void s!.delete(cb); },
    request: async (type: string, params: never, o?: { signal?: AbortSignal }) => { calls.push(type); const h = handlers[type] ?? defaults[type]; if (!h) throw new Error(`unexpected ${type}`); return h(params, o); },
  };
  return { client: client as unknown as RecorderDeps['client'], emit, calls };
}

function setup(over: Partial<RecorderDeps> = {}, handlers: Parameters<typeof fake>[0] = {}) {
  const f = fake(handlers);
  const ready = vi.fn();
  const deps: RecorderDeps = {
    client: f.client, paths: async () => ({ sessionsDir: 'C:/data/profiler', workspaceKey: 'k' }), now: () => 1000, onReady: ready,
    resolveProject: async (t, configuration) => ({ name: t.name, configuration, framework: 'net8.0', dll: 'C:/p/bin/Release/net8.0/App.dll', cwd: 'C:/p/bin/Release/net8.0', outputDirs: ['C:/p/bin/Release/net8.0'], userModules: ['App'] }),
    build: async () => true, exists: async () => true, launchInRunWindow: async () => 42, ...over,
  };
  return { rec: new Recorder(deps), ...f, ready, deps };
}
const attach = { target: { kind: 'process', pid: 42, label: 'App (PID 42)' } as const, preset: presetById('find'), options: DEFAULT_OPTIONS, configuration: 'Release' as const };
const project = { ...attach, target: { kind: 'project', projectPath: 'C:/p/App.csproj', name: 'App' } as const };
const state = (): string => useRecording.getState().m.state;
const failure = (): string | undefined => useRecording.getState().m.failure?.code;

beforeEach(() => { useRecording.setState({ m: { ...useRecording.getState().m, state: 'idle', failure: null } }); useRecording.getState().dispatch({ type: 'reset' }); patchHostState({ status: 'ready' }); });

describe('Recorder', () => {
  it('records a running process, saves, analyzes and reports ready', async () => {
    const { rec, calls, ready } = setup();
    await rec.start(attach);
    expect(state()).toBe('recording');
    expect(useProfilerStatus.getState().phase).toBe('recording');
    await rec.stop();
    await tick(); await tick();
    expect(state()).toBe('ready');
    expect(calls).toEqual(['env.check', 'session.start', 'session.stop', 'session.open', 'analyze.start']);
    expect(ready).toHaveBeenCalledOnce();
    expect(useProfilerStatus.getState().phase).toBe('idle');
  });

  it('builds a project in Release, launches it in the Run window and attaches', async () => {
    const build = vi.fn(async () => true);
    const launch = vi.fn(async () => 42);
    const { rec, calls } = setup({ build, launchInRunWindow: launch });
    await rec.start(project);
    expect(build).toHaveBeenCalledWith(expect.objectContaining({ configuration: 'Release', framework: 'net8.0' }));
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ dll: 'C:/p/bin/Release/net8.0/App.dll' }));
    expect(state()).toBe('recording');
    expect(useRecording.getState().context?.userModules).toEqual(['App']);
    expect(useRecording.getState().builtRelease).toBe(true);
    expect(calls).toContain('session.start');
    await rec.stop();
  });

  it('Startup launches suspended through the host and does not use the Run window', async () => {
    const launch = vi.fn(async () => 1);
    let params: { mode?: string; suspendOnStartup?: boolean; exePath?: string } = {};
    const { rec } = setup({ launchInRunWindow: launch }, { 'session.start': (p: never) => { params = p; return { sessionId: 's1', pid: 9 }; } });
    await rec.start({ ...project, preset: presetById('startup') });
    expect(launch).not.toHaveBeenCalled();
    expect(params).toMatchObject({ mode: 'launch', suspendOnStartup: true, exePath: 'C:/p/bin/Release/net8.0/App.dll' });
    await rec.stop();
  });

  it('asks the host to wait for the runtime only for an app the IDE has just launched', async () => {
    const seen: { waitForRuntime?: boolean }[] = [];
    const handlers = { 'session.start': (p: never) => { seen.push(p); return { sessionId: 's1', pid: 42 }; } };
    for (const req of [project, { ...project, target: { kind: 'process', pid: 7, label: 'App' } as const }]) {
      useRecording.getState().dispatch({ type: 'reset' });
      const { rec } = setup({}, handlers);
      await rec.start({ ...req, preset: presetById('cpu') });
      await rec.stop();
      useRecording.setState(useRecording.getInitialState(), true);
    }
    expect(seen.map((p) => p.waitForRuntime)).toEqual([true, undefined]);
  });

  describe('failure at each step becomes a friendly failed state', () => {
    const cases: [string, Partial<RecorderDeps>, Parameters<typeof fake>[0], string][] = [
      ['host cannot start', { client: { ...fake().client, ensureStarted: async () => { throw new ProfilerError('E_HOST_MISSING', 'missing'); } } as never }, {}, 'E_HOST_MISSING'],
      ['pre-flight', {}, { 'env.check': () => { throw new ProfilerError('E_LOW_MEMORY', 'low'); } }, 'E_LOW_MEMORY'],
      ['build fails', { build: async () => false }, {}, 'E_BUILD_FAILED'],
      ['output missing', { exists: async () => false }, {}, 'E_NO_OUTPUT'],
      ['launch fails', { launchInRunWindow: async () => { throw new ProfilerError('E_NO_PID', 'x'); } }, {}, 'E_NO_PID'],
      ['session.start refused', {}, { 'session.start': () => { throw new ProfilerError('E_ARCH_MISMATCH', 'arch'); } }, 'E_ARCH_MISMATCH'],
      ['session.open fails', {}, { 'session.open': () => { throw new ProfilerError('E_SESSION_CORRUPT', 'bad'); } }, 'E_SESSION_CORRUPT'],
      ['analysis fails', {}, { 'analyze.start': () => { throw new ProfilerError('E_INTERNAL', 'boom'); } }, 'E_INTERNAL'],
    ];
    for (const [name, over, handlers, code] of cases) {
      it(name, async () => {
        const { rec } = setup(over, handlers);
        await rec.start(project);
        if (state() === 'recording') { await rec.stop(); await tick(); await tick(); }
        expect(state()).toBe('failed');
        expect(failure()).toBe(code);
        expect(useRecording.getState().m.failure?.hint).not.toBe('');
      });
    }
  });

  it('Stop while building cancels: nothing is recorded', async () => {
    let finish!: (ok: boolean) => void;
    const { rec, calls } = setup({ build: () => new Promise<boolean>((r) => { finish = r; }) });
    const started = rec.start(project);
    await tick();
    expect(state()).toBe('preparing');
    await rec.stop();
    expect(state()).toBe('idle');
    finish(true);
    await started;
    expect(state()).toBe('idle');
    expect(calls).not.toContain('session.start');
  });

  it('cancelling the analysis keeps the session and ends in ready', async () => {
    const { rec } = setup({}, { 'analyze.start': (_p: never, o) => new Promise((_, rej) => o?.signal?.addEventListener('abort', () => rej(new ProfilerError('E_CANCELLED', 'c')))) });
    await rec.start(attach);
    await rec.stop();
    await tick(); await tick();
    expect(state()).toBe('analyzing');
    rec.cancelAnalysis();
    await tick();
    expect(state()).toBe('ready');
    expect(useRecording.getState().m.analysisCancelled).toBe(true);
  });

  it('the app exiting while recording still saves and analyzes what was recorded', async () => {
    const { rec, emit } = setup();
    await rec.start(project);
    useRecording.getState().dispatch({ type: 'targetExited' });
    emit('session.state', { sessionId: 's1', state: 'saved', elapsedMs: 2000, fileBytes: 9, lostEvents: 0, reason: null });
    await tick(); await tick();
    expect(state()).toBe('ready');
    expect(useRecording.getState().m.endedEarly).toBe('targetExited');
  });

  it('the host dying during a recording fails it with a clear code', async () => {
    const { rec } = setup();
    await rec.start(attach);
    patchHostState({ status: 'failed', message: 'The profiler stopped unexpectedly.' });
    await tick();
    expect(state()).toBe('failed');
    expect(failure()).toBe('E_HOST_EXITED');
  });

  it('progress events update elapsed time and lost events; a second start while busy is ignored', async () => {
    const { rec, emit, calls } = setup();
    await rec.start(attach);
    emit('session.progress', { sessionId: 's1', elapsedMs: 4000, fileBytes: 2048, lostEvents: 3 });
    emit('session.progress', { sessionId: 'other', elapsedMs: 9000, fileBytes: 1, lostEvents: 99 });
    expect(useRecording.getState().m).toMatchObject({ elapsedMs: 4000, fileBytes: 2048, lostEvents: 3 });
    await rec.start(attach);
    expect(calls.filter((c) => c === 'session.start').length).toBe(1);
    await rec.stop();
  });
});
