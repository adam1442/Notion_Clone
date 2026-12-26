// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Open/close the Profiler window and switch views 200 times: no listener, timer or frame callback may stay behind.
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
  vi.spyOn(profilerHost, 'request').mockImplementation((async (type: string) => (type === 'session.list' ? { total: 0, sessions: [] } : new Promise(() => {}))) as never); // views stay in their loading state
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

type Listener = [EventTarget, string, unknown, boolean];

/** Counts what is added and not removed on window/document, and intervals / frames that are never cancelled. */
function track() {
  const listeners: Listener[] = [];
  const intervals = new Set<unknown>();
  const restore: (() => void)[] = [];
  const capture = (o: unknown): boolean => (typeof o === 'boolean' ? o : !!(o as AddEventListenerOptions | undefined)?.capture);
  for (const target of [window, document] as EventTarget[]) {
    const add = target.addEventListener;
    const remove = target.removeEventListener;
    target.addEventListener = function (type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
      if (!listeners.some(([t, ty, f, c]) => t === target && ty === type && f === fn && c === capture(o))) listeners.push([target, type, fn, capture(o)]);
      add.call(this, type, fn, o);
    };
    target.removeEventListener = function (type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
      const i = listeners.findIndex(([t, ty, f, c]) => t === target && ty === type && f === fn && c === capture(o));
      if (i >= 0) listeners.splice(i, 1);
      remove.call(this, type, fn, o);
    };
    restore.push(() => { target.addEventListener = add; target.removeEventListener = remove; });
  }
  const set = window.setInterval.bind(window);
  const clear = window.clearInterval.bind(window);
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => { const id = set(fn, ms); intervals.add(id); return id; }) as never);
  vi.spyOn(globalThis, 'clearInterval').mockImplementation(((id: number) => { intervals.delete(id); clear(id); }) as never);
  return { listeners, intervals, restore: () => restore.forEach((f) => f()) };
}

/** jsdom has no ResizeObserver; this one remembers which instances still observe something. */
const observing = new Set<object>();
globalThis.ResizeObserver = class { observe() { observing.add(this); } unobserve() { observing.delete(this); } disconnect() { observing.delete(this); } } as unknown as typeof ResizeObserver;

const VIEWS = ['overview', 'insights', 'cpu', 'memory', 'gc', 'events', 'freezes', 'sessions', 'live'] as const;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('profiler window leaks', () => {
  it('switching views and reopening 200 times leaves nothing behind', async () => {
    readyHost();
    useSessions.setState({ selected: session, list: [session] });
    // Warm-up: lazy chunks and one-time (module level) listeners load on the first visit.
    await render();
    for (const view of VIEWS) { await act(async () => { useProfilerUi.setState({ view: view as never }); }); await act(async () => { await new Promise((r) => setTimeout(r, 60)); }); }
    act(() => root!.unmount()); root = null; el.remove();

    const t = track();
    try {
      for (let cycle = 0; cycle < 20; cycle++) {
        el = document.createElement('div');
        document.body.appendChild(el);
        root = createRoot(el);
        await act(async () => { root!.render(createElement(ProfilerPanel)); });
        for (let i = 0; i < 10; i++) { await act(async () => { useProfilerUi.setState({ view: VIEWS[(cycle + i) % VIEWS.length] as never }); }); await tick(); }
        act(() => root!.unmount()); root = null; el.remove();
      }
      expect(t.listeners.map(([, type]) => type)).toEqual([]);
      expect(t.intervals.size).toBe(0);
      expect(observing.size).toBe(0);
    } finally { t.restore(); }
  }, 120_000);
});
