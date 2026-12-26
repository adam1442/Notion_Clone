// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { profilerHost } from '@/features/profiler/host/client';
import type { Session } from '@/features/profiler/host/protocol';
import { IDLE } from '@/features/profiler/model/recordingMachine';
import { envRows } from '@/features/profiler/views/model';
import ProfilerPanel from '@/features/profiler/views/ProfilerPanel';
import { patchHostState, INITIAL_HOST_STATE, useProfilerHost } from '@/features/profiler/store/hostStore';
import { useRecording } from '@/features/profiler/store/recordingStore';
import { useSessions } from '@/features/profiler/store/sessionsStore';
import { useProfilerUi } from '@/features/profiler/store/uiStore';

const trust = vi.hoisted(() => ({ trusted: true }));
vi.mock('@/app/services', () => ({
  platform: () => ({ system: { info: async () => ({ os: 'windows', arch: 'x64', appDataDir: 'C:/data', exeDir: 'C:/app', portable: true, homeDir: 'C:/u' }) }, fs: { stat: async () => null }, process: {} }),
}));
vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => trust.trusted, useTrust: (s: (t: { trusted: boolean }) => unknown) => s(trust) }));
vi.mock('@/features/run/runService', () => ({ useRuns: (s: (x: { sessions: never[] }) => unknown) => s({ sessions: [] }), isActiveStatus: () => false }));
vi.mock('@/features/run/configStore', () => ({
  useRunConfigs: (s: (x: { user: never[]; auto: never[] }) => unknown) => s({ user: [], auto: [] }),
  mergedConfigs: () => [{ id: 'c1', name: 'MyApp', type: 'dotnet-project', projectPath: 'C:/p/MyApp.csproj' }], selectedConfig: () => undefined,
}));
vi.mock('@/features/profiler/session/service', () => ({ recorder: { stop: vi.fn(), cancelAnalysis: vi.fn(), reset: vi.fn() }, profileTarget: vi.fn(), currentPid: () => null, snapshotOf: vi.fn(), markMoment: vi.fn() }));
vi.mock('@/features/profiler/session/paths', () => ({ getPaths: async () => ({ sessionsDir: 'C:/data/profiler', workspaceKey: 'k' }) }));
vi.mock('@/features/profiler/model/overview', async (orig) => ({
  ...(await orig<typeof import('@/features/profiler/model/overview')>()),
  loadOverviewData: async (_c: unknown, session: Session) => ({
    session, failed: [],
    gc: { count: 2, gen0: 2, gen1: 0, gen2: 0, induced: 0, totalPauseMs: 5, p50PauseMs: 2, p95PauseMs: 3, maxPauseMs: 4, timeInGcPercent: 0.8, maxGcHeap: null, maxHeapBytes: null, committedBytes: null, pauseHistogram: [] },
    exceptions: { total: 0, listed: 0, groups: 0, firstChance: true, capped: false },
    freezes: { rows: [], info: { thresholdMs: 100, janky: 0, freeze: 0, hang: 0, startupBusyMs: 0, threads: [] } },
  }),
}));

const env = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'tools/ProfilerHost.Tests/golden/env.check.response.json'), 'utf8')).result;
const session = { sessionId: 's1', title: 'MyApp — today', state: 'analyzed', durationMs: 30_000, fileBytes: 1e6, lostEvents: 0, partial: false, truncated: false, limitHit: null, target: { name: 'MyApp', configuration: 'release', runtimeVersion: '10.0.1' } } as unknown as Session;

function readyHost(): void {
  vi.spyOn(profilerHost, 'envCheck').mockResolvedValue(env);
  vi.spyOn(profilerHost, 'request').mockImplementation((async (type: string) => (type === 'session.list' ? { total: 0, sessions: [] } : {})) as never);
  patchHostState({ status: 'ready' });
}

/** Lazy views load through dynamic import: wait for the text instead of sleeping. */
async function until(text: string, ms = 4000): Promise<void> {
  const t0 = Date.now();
  while (!el.textContent?.includes(text) && Date.now() - t0 < ms) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
}

let root: Root | null = null;
let el: HTMLElement;
async function render(): Promise<void> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(createElement(ProfilerPanel)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
}

beforeEach(() => {
  trust.trusted = true;
  useProfilerHost.setState({ ...INITIAL_HOST_STATE });
  useRecording.setState({ m: IDLE });
  useSessions.setState({ list: [], selected: null, error: null, loading: false });
  useProfilerUi.setState({ view: 'overview', explain: null, explainOpen: true });
});
afterEach(() => { act(() => root?.unmount()); root = null; el?.remove(); vi.restoreAllMocks(); profilerHost.dispose(); });

describe('profiler panel states', () => {
  it('not trusted: explains, offers Trust and never starts the host', async () => {
    trust.trusted = false;
    const spy = vi.spyOn(profilerHost, 'envCheck');
    await render();
    expect(el.textContent).toContain('Restricted Mode');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Trust this folder'))).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('host missing: friendly recovery card with Locate, instructions and log', async () => {
    await render();
    expect(el.textContent).toContain('was not found');
    const labels = [...el.querySelectorAll('button')].map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(['Locate ProfilerHost…', 'Show log', 'Download instructions']));
    expect(el.querySelector('[role="alert"], [role="status"]')).toBeTruthy();
  });

  it('ready and idle: the start screen with presets, a target and the Record button', async () => {
    readyHost();
    await render();
    expect(el.textContent).toContain('What is the problem?');
    expect(el.textContent).toContain('Find problems');
    expect(el.textContent).toContain('MyApp');
    const record = [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Record');
    expect(record?.hasAttribute('disabled')).toBe(false);
    // Simple mode hides the advanced rail entries.
    expect(el.querySelector('nav')?.textContent).not.toContain('Threads');
  });

  it('recording: shows progress, lost events, live cards and Stop', async () => {
    readyHost();
    useRecording.setState({ m: { ...IDLE, state: 'recording', title: 'MyApp', sessionId: 's1', pid: 5, elapsedMs: 12_000, lostEvents: 0, fileBytes: 2048 }, plannedMs: 30_000 });
    await render();
    await until('Recording 00:12');
    expect(el.textContent).toContain('Recording 00:12 / 00:30');
    expect(el.textContent).toContain('Lost events: 0');
    expect(el.textContent).toContain('Now use your app');
    expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40');
    expect([...el.querySelectorAll('button')].some((b) => b.getAttribute('aria-label') === 'Stop')).toBe(true);
  });

  it('analyzing: phase text and Cancel analysis', async () => {
    readyHost();
    useRecording.setState({ m: { ...IDLE, state: 'analyzing', title: 'MyApp', analyzePhase: 'Reading samples', analyzePercent: 40 } });
    await render();
    await until('Reading samples');
    expect(el.textContent).toContain('Reading samples');
    expect(el.textContent).toContain('Cancel analysis');
  });

  it('ready with a session: Overview with health ring, data quality and green ticks', async () => {
    readyHost();
    useRecording.setState({ m: { ...IDLE, state: 'ready', session } });
    useSessions.setState({ selected: session });
    await render();
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(el.textContent).toContain('Data quality');
    expect(el.textContent).toContain('Good');
    expect(el.textContent).toContain('GC is healthy: 0.8 % of the time');
    expect(el.querySelector('[role="img"][aria-label^="Health"]')).toBeTruthy();
    expect(el.textContent).toContain('Nothing stands out');
  });

  it('failed recording: message, hint and a fix button', async () => {
    readyHost();
    useRecording.setState({ m: { ...IDLE, state: 'failed', failure: { code: 'E_BUILD_FAILED', message: 'The project did not build.', hint: 'Fix the build errors.' } } });
    await render();
    expect(el.textContent).toContain('The project did not build.');
    expect(el.textContent).toContain('Fix the build errors.');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent === 'Show build output')).toBe(true);
  });

  it('the Live page subscribes while it is shown and unsubscribes when left', async () => {
    readyHost();
    const calls: [string, unknown][] = [];
    vi.spyOn(profilerHost, 'request').mockImplementation((async (type: string, params: unknown) => { calls.push([type, params]); return type === 'session.list' ? { total: 0, sessions: [] } : type === 'live.subscribe' ? { subscriptionId: 'sub-1' } : {}; }) as never);
    useProfilerUi.setState({ manualPid: 99 });
    await render();
    await act(async () => { useProfilerUi.setState({ targetKey: 'pid:99' }); }); // after loadPrefs() has run
    const rail = (name: string) => [...el.querySelectorAll('nav button')].find((b) => b.textContent?.includes(name)) as HTMLButtonElement;
    await act(async () => { rail('Live').click(); });
    await until('Live monitor');
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(calls.filter(([t]) => t === 'live.subscribe')).toEqual([['live.subscribe', { pid: 99, intervalMs: 1000 }]]);
    await act(async () => { rail('Overview').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(calls.some(([t, p]) => t === 'live.unsubscribe' && (p as { subscriptionId: string }).subscriptionId === 'sub-1')).toBe(true);
  });

  it('rail buttons switch views and expose aria-current', async () => {
    readyHost();
    await render();
    const live = [...el.querySelectorAll('nav button')].find((b) => b.textContent?.includes('Live'))!;
    await act(async () => { (live as HTMLButtonElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(live.getAttribute('aria-current')).toBe('page');
  });
});

describe('environment rows (kept from the first shell)', () => {
  it('turns the environment check into rows with tones', () => {
    const rows = envRows({ status: 'ready', checking: false, env });
    expect(rows.map((r) => [r.id, r.tone])).toEqual([['host', 'ok'], ['runtime', 'ok'], ['memory', 'warn'], ['disk', 'ok']]);
  });
});

describe('keyboard and names (Agent 12)', () => {
  beforeEach(() => { localStorage.clear(); localStorage.setItem('kekenik.profiler.tour.v1', 'seen'); });
  const key = (target: Element, k: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

  it('the page list is one tab stop and arrows move inside it', async () => {
    readyHost();
    await render();
    const rail = () => [...el.querySelectorAll<HTMLButtonElement>('.kp-rail-btn')];
    expect(rail().filter((b) => b.tabIndex === 0)).toHaveLength(1);
    await key(rail()[0], 'ArrowDown');
    expect(useProfilerUi.getState().view).toBe('live');
    expect(document.activeElement).toBe(rail()[1]);
    await key(rail()[1], 'ArrowUp');
    expect(useProfilerUi.getState().view).toBe('overview');
  });

  it('every button has a name; ? opens the shortcut list; Learn is a toggle', async () => {
    readyHost();
    await render();
    for (const b of el.querySelectorAll('button')) expect(b.getAttribute('aria-label') || b.textContent?.trim() || b.title, b.outerHTML).toBeTruthy();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent === 'Learn' && b.getAttribute('aria-pressed') === 'false')).toBe(true);
    await key(el.querySelector('.kp-rail-btn')!, '?');
    expect(document.body.textContent).toContain('Keyboard shortcuts');
  });

  it('a Debug configuration offers one click back to Release', async () => {
    readyHost();
    await render();
    await act(async () => { useProfilerUi.setState({ configuration: 'Debug' }); });
    await until('Release build recommended');
    const use = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Use Release')!;
    await act(async () => use.click());
    expect(useProfilerUi.getState().configuration).toBe('Release');
  });
});
