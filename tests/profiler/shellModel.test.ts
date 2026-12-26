import { describe, expect, it } from 'vitest';
import { ProfilerError } from '@/features/profiler/host/client';
import { describeError, hostProblem, toFailure } from '@/features/profiler/model/errors';
import { placeholderHealth, THRESHOLDS, type HealthInput } from '@/features/profiler/model/health';
import { buildOverview, dataQuality, type OverviewData } from '@/features/profiler/model/overview';
import { buildSettings, DEFAULT_OPTIONS, presetById, PRESETS } from '@/features/profiler/model/presets';
import { quotaSummary, sessionDate } from '@/features/profiler/model/quota';
import { buildTargetOptions, defaultTargetKey } from '@/features/profiler/model/targetList';
import { outputDllPath, pickFramework, userAssemblies, workspaceKeyOf } from '@/features/profiler/model/targets';
import type { Session } from '@/features/profiler/host/protocol';

const base: HealthInput = { durationMs: 30_000, timeInGcPercent: 1, maxGcPauseMs: 20, freezes: { janky: 0, freeze: 0, hang: 0, longestMs: 0 }, exceptionsTotal: 0, lostEvents: 0 };

describe('error → message mapping', () => {
  it('uses host messages and hints, and adds fix actions', () => {
    const f = describeError(new ProfilerError('E_HOST_MISSING', 'The profiler component was not found.'));
    expect(f.message).toContain('not found');
    expect(f.hint).toContain('Settings');
    expect(f.actions).toEqual(['locateHost', 'showLog']);
    expect(describeError(new ProfilerError('E_NOT_TRUSTED', 'x')).actions).toEqual(['trust']);
    expect(describeError({ code: 'E_LOW_DISK', message: 'Low disk' }).actions).toContain('openSessions');
  });
  it('own codes and unknown errors never leak raw text or stacks', () => {
    expect(describeError({ code: 'E_BUILD_FAILED' })).toMatchObject({ message: expect.stringContaining('did not build'), actions: ['openBuild', 'retry'] });
    const odd = describeError(new TypeError("Cannot read properties of undefined (reading 'x')"));
    expect(odd.code).toBe('E_INTERNAL');
    expect(odd.message).not.toContain('Cannot read');
    expect(toFailure(null).code).toBe('E_INTERNAL');
  });
  it('maps host status to problem cards', () => {
    expect(hostProblem('untrusted')?.actions).toEqual(['trust']);
    expect(hostProblem('missing')?.actions).toContain('locateHost');
    expect(hostProblem('ready')).toBeNull();
    expect(hostProblem('stopped')).toBeNull();
  });
});

describe('placeholder health formula (placeholder-v1)', () => {
  it('a quiet app scores 100 with every item healthy', () => {
    const h = placeholderHealth(base);
    expect([h.score, h.label, h.problems, h.warnings, h.healthy, h.formula]).toEqual([100, 'healthy', 0, 0, 4, 'placeholder-v1']);
  });
  it('applies documented thresholds', () => {
    expect(placeholderHealth({ ...base, timeInGcPercent: THRESHOLDS.gcPercent.warn }).items.find((i) => i.id === 'gc')?.tone).toBe('warn');
    expect(placeholderHealth({ ...base, timeInGcPercent: THRESHOLDS.gcPercent.bad }).score).toBe(75);
    expect(placeholderHealth({ ...base, maxGcPauseMs: 500 }).items.find((i) => i.id === 'gcPause')?.tone).toBe('bad');
    expect(placeholderHealth({ ...base, exceptionsTotal: 30 * 10 }).items.find((i) => i.id === 'exceptions')?.tone).toBe('warn');
    expect(placeholderHealth({ ...base, exceptionsTotal: 30 * 100 }).items.find((i) => i.id === 'exceptions')?.tone).toBe('bad');
  });
  it('freezes dominate; the score is clamped to 0–100', () => {
    const h = placeholderHealth({ ...base, timeInGcPercent: 50, maxGcPauseMs: 900, exceptionsTotal: 99999, freezes: { janky: 9, freeze: 3, hang: 2, longestMs: 6000 } });
    expect(h.score).toBe(0);
    expect(h.label).toBe('problems');
    expect(placeholderHealth({ ...base, freezes: { janky: 2, freeze: 0, hang: 0, longestMs: 150 } }).label).toBe('attention');
  });
  it('knows nothing ⇒ no score instead of a made-up 100', () => {
    const h = placeholderHealth({ durationMs: 1000, timeInGcPercent: null, maxGcPauseMs: null, freezes: null, exceptionsTotal: null, lostEvents: null });
    expect([h.score, h.label]).toEqual([null, 'unknown']);
  });
});

const session = (over: Partial<Session> = {}): Session => ({ sessionId: 's', title: 'App', durationMs: 30_000, fileBytes: 5 * 1024 * 1024, lostEvents: 0, partial: false, truncated: false, limitHit: null, target: { configuration: 'release', name: 'App', runtimeVersion: '10.0.1' }, ...over } as Session);

describe('overview model', () => {
  it('labels data quality honestly', () => {
    expect(dataQuality(session()).kind).toBe('good');
    expect(dataQuality(session({ lostEvents: 12 }))).toMatchObject({ kind: 'lost', hint: expect.stringContaining('12') });
    expect(dataQuality(session({ lostEvents: null })).kind).toBe('unknown');
    expect(dataQuality(session({ truncated: true })).kind).toBe('truncated');
    expect(dataQuality(session({ limitHit: 'fileSize' })).kind).toBe('truncated');
  });
  it('healthy values carry a green sentence; the worst freeze leads the "look at" list', () => {
    const data: OverviewData = {
      session: session(), failed: [],
      gc: { count: 3, gen0: 3, gen1: 0, gen2: 0, induced: 0, totalPauseMs: 20, p50PauseMs: 5, p95PauseMs: 9, maxPauseMs: 12, timeInGcPercent: 0.8, maxHeapBytes: null, committedBytes: null, pauseHistogram: [] },
      exceptions: { total: 0, listed: 0, groups: 0, firstChance: true, capped: false },
      freezes: { rows: [{ id: 1, durationMs: 1200, severity: 'freeze', culprit: { name: 'MainViewModel.Load' }, file: 'C:/p/Main.cs', line: 12 } as never], info: { thresholdMs: 100, janky: 0, freeze: 1, hang: 0, startupBusyMs: 0, threads: [1] } },
      series: [{ id: 'cpu', unit: '%', label: 'CPU', estimate: false, t: [0, 1000], v: [10, 80] }, { id: 'workingSet', unit: 'bytes', label: 'WS', estimate: false, t: [0, 1000], v: [1e8, 2e8] }],
      hot: [{ percentOfTotal: 61, method: { name: 'Parser.Split', file: null, line: null } } as never],
    };
    const m = buildOverview(data);
    const card = (id: string) => m.cards.find((c) => c.id === id)!;
    expect(card('gcTime').note).toBe('GC is healthy: 0.8 % of the time');
    expect(card('cpuPeak').value).toBe('80 %');
    expect(card('memPeak').value).toBe('190.7 MB');
    expect(card('freezes').tone).toBe('bad');
    expect(m.look[0]).toMatchObject({ id: 'freeze', tone: 'bad', where: 'C:/p/Main.cs:12' });
    expect(m.look[0]!.title).toBe('The window froze for 1.2 s');
    expect(m.look.map((l) => l.id)).toContain('hot');
    expect(m.look.length).toBeLessThanOrEqual(3);
  });
  it('missing parts show a dash, not a zero', () => {
    const m = buildOverview({ session: session(), failed: ['gc', 'freezes'] });
    expect(m.cards.map((c) => c.value)).toEqual(['—', '—', '—', '—', '—', '—']);
    expect(m.health.score).toBeNull();
  });
});

describe('presets and recording settings', () => {
  it('Simple has exactly one preset; Startup launches suspended', () => {
    expect(PRESETS.filter((p) => p.simple).map((p) => p.id)).toEqual(['find']);
    expect(presetById('startup').launchSuspended).toBe(true);
    expect(PRESETS.filter((p) => p.launchSuspended).length).toBe(1);
  });
  it('clamps user input and adds freezes only with a profile that can see them', () => {
    const s = buildSettings(presetById('memory'), { ...DEFAULT_OPTIONS, durationSeconds: 9999, bufferMB: 1, includeFreezes: true });
    expect(s.profile).toBe('full');
    expect(s.goals).toContain('freeze');
    expect(s.bufferMB).toBe(16);
    expect(s.durationSeconds).toBeLessThanOrEqual(300);
    expect(buildSettings(presetById('memory'), { ...DEFAULT_OPTIONS, includeFreezes: false }).profile).toBe('memory');
    expect(buildSettings(presetById('cpu'), DEFAULT_OPTIONS)).toMatchObject({ profile: 'cpu', durationSeconds: 30, bufferMB: 64, networkEvents: false });
  });
});

describe('sessions quota and dates', () => {
  it('shows used / quota with a tone', () => {
    const MB = 1024 * 1024;
    expect(quotaSummary([{ fileBytes: 100 * MB }], 1000)).toMatchObject({ percent: 10, tone: 'ok', text: '100.0 MB of 1000.0 MB used' });
    expect(quotaSummary([{ fileBytes: 850 * MB }], 1000).tone).toBe('warn');
    expect(quotaSummary([{ fileBytes: 990 * MB }], 1000).tone).toBe('bad');
    expect(quotaSummary([], 1000).percent).toBe(0);
    expect(quotaSummary([{ fileBytes: 5000 * MB }], 1000).percent).toBe(100);
  });
  it('formats today and older dates', () => {
    const now = new Date(2026, 4, 10, 18, 0, 0);
    expect(sessionDate(new Date(2026, 4, 10, 14, 2).toISOString(), now)).toBe('Today 14:02');
    expect(sessionDate(new Date(2026, 4, 9, 9, 5).toISOString(), now)).toBe('2026-05-09 09:05');
  });
});

describe('targets', () => {
  it('lists running apps first, then projects, deduplicated, Persian names intact', () => {
    const o = buildTargetOptions({ projects: [{ path: 'C:/p/برنامه/App.csproj', name: 'برنامه' }, { path: 'C:/p/برنامه/App.csproj', name: 'dup' }], runs: [{ pid: 5, label: 'App (PID 5)' }], manualPid: 5 });
    expect(o.map((x) => x.key)).toEqual(['pid:5', 'project:C:/p/برنامه/App.csproj']);
    expect(o[1]!.label).toContain('برنامه');
    expect(defaultTargetKey(o, null, 'C:/p/برنامه/App.csproj')).toBe('project:C:/p/برنامه/App.csproj');
    expect(defaultTargetKey(o, 'pid:5')).toBe('pid:5');
    expect(defaultTargetKey(o, 'gone')).toBe('project:C:/p/برنامه/App.csproj');
    expect(defaultTargetKey([], null)).toBeNull();
  });
  it('picks the newest modern framework and the default MSBuild output path', () => {
    expect(pickFramework(['net48', 'net8.0', 'net10.0-windows'])).toBe('net10.0-windows');
    expect(pickFramework(['net8.0', 'net9.0'], 'net8.0')).toBe('net8.0');
    expect(() => pickFramework(['net48', 'netstandard2.0'])).toThrow(/\.NET 6/);
    expect(outputDllPath('C:/p/App/App.csproj', 'App', 'Release', 'net8.0')).toBe('C:/p/App/bin/Release/net8.0/App.dll');
  });
  it('"my code" = the project plus its project references', () => {
    expect(userAssemblies('App', ['..\\Lib\\Lib.csproj', '../Core/Core.csproj'], 'C:/p/App/App.csproj', (p) => (p.endsWith('Lib.csproj') ? 'Company.Lib' : undefined)).sort()).toEqual(['App', 'Company.Lib', 'Core']);
  });
  it('workspace key is 16 hex chars and ignores case, slashes and a trailing slash', async () => {
    const a = await workspaceKeyOf('C:\\Work\\App\\');
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await workspaceKeyOf('c:/work/app')).toBe(a);
    expect(await workspaceKeyOf('c:/work/other')).not.toBe(a);
  });
});
