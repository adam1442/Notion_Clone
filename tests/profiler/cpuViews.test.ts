// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCpuStore, history } from '@/features/profiler/cpu/cpuStore';
import { CpuContext } from '@/features/profiler/cpu/useCpu';
import { ProfilerError } from '@/features/profiler/host/client';
import type { CpuQueries } from '@/features/profiler/host/cpuQueries';
import type { CallTreeRow, DiffRow, FlameRow, HotSpotRow, Method, QueryResult, Session, ThreadRow } from '@/features/profiler/host/protocol';
import { useSessions } from '@/features/profiler/store/sessionsStore';

const method = (id: number, name: string, extra: Partial<Method> = {}): Method => ({ methodId: id, name, typeName: '', namespace: 'My.App', module: 'App', token: id, isUserCode: true, file: null, line: null, rawName: name, isGenerated: false, sourceHint: null, ...extra });
const hot = (i: number): HotSpotRow => ({ id: i, methodId: i, method: method(i, `Type${i}.Run`), inclusiveSamples: 10, exclusiveSamples: 5, inclusiveMs: 10, exclusiveMs: 5, timeKind: 'wall', waitSamples: 0, nativeSamples: 0, percentOfTotal: 50, percentSelf: 25 });
const crow = (id: number, parentId: number | null, childCount: number): CallTreeRow => ({ ...hot(id), id, parentId, childCount, recursive: false });
const summary = { samples: 'all' as const, totalMs: 100, totalSamples: 100, runningSamples: 100, waitingSamples: 0, nativeSamples: 0, idleSamplesHidden: 0, truncatedStacks: 0, medianIntervalMs: 1, durationMs: 100, gaps: [], capped: false };
const result = <R>(rows: R[], total = rows.length, offset = 0): QueryResult<R> => ({ view: 'cpu.hotspots', total, offset, rows, series: null, timeKind: 'wall', lostEvents: 0, partial: false, summary });
const session = { sessionId: 's1', title: 'Now', target: { name: 'MyApp' } } as unknown as Session;

let root: Root | null = null;
let el: HTMLElement;
let errors: ReturnType<typeof vi.spyOn>;

async function mount(view: unknown, queries: Partial<Record<keyof CpuQueries, unknown>>): Promise<void> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  const value = { queries: { cancel: () => undefined, setFilter: () => undefined, ...queries } as unknown as CpuQueries, session, rev: 1, myCode: true };
  const mod = view as { default: never };
  await act(async () => { root!.render(createElement(CpuContext.Provider, { value }, createElement(mod.default))); });
}
const until = async (pred: () => boolean, ms = 3000): Promise<void> => {
  const t0 = Date.now();
  while (!pred() && Date.now() - t0 < ms) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
const text = (): string => el.textContent ?? '';

beforeEach(() => {
  class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = RO;
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  useCpuStore.getState().reset();
  useCpuStore.setState({ coachSeen: { hotspots: true, calltree: true, flame: true, callers: true, threads: true } });
  useSessions.setState({ list: [session, { ...session, sessionId: 's0', title: 'Before' } as Session], selected: session });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  el.remove();
  history.clear();
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

describe('Hot spots view', () => {
  it('shows a friendly empty state', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    await mount(mod, { hotSpots: async () => result<HotSpotRow>([]) });
    await until(() => text().includes('No samples here'));
    expect(text()).toContain('No samples here');
  });

  it('shows skeleton rows (no data, no error) while loading', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    await mount(mod, { hotSpots: () => new Promise(() => undefined) });
    expect(el.querySelectorAll('.vrow .kp-hs').length).toBe(0);
    expect(el.querySelectorAll('.kp-row-skel').length).toBeGreaterThan(0);
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(text()).not.toContain('No samples here');
  });

  it('shows the error with a hint instead of crashing', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    await mount(mod, { hotSpots: async () => { throw new ProfilerError('E_SESSION_CORRUPT', 'The analysis cache could not be read back.'); } });
    await until(() => el.querySelector('[role=alert]') !== null);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });

  it('mounts only a window of 50 000 rows and fetches pages on demand', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    const hotSpots = vi.fn(async (o: { offset?: number; limit?: number }) => {
      const offset = o.offset ?? 0;
      return result(Array.from({ length: Math.min(o.limit ?? 100, 50_000 - offset) }, (_, i) => hot(offset + i + 1)), 50_000, offset);
    });
    await mount(mod, { hotSpots });
    await until(() => text().includes('Type1.Run'));
    const mounted = el.querySelectorAll('.vrow').length;
    expect(mounted).toBeGreaterThan(5);
    expect(mounted).toBeLessThan(80);
    expect(text()).toContain('Type1.Run');
    expect(text()).toContain('50,000');
    expect(hotSpots.mock.calls.length).toBeLessThanOrEqual(3);
    expect(hotSpots.mock.calls[0]![0]).toMatchObject({ offset: 0, limit: 100, myCodeOnly: true, sort: { key: 'exclusive', desc: true } });
  });

  it('asks the host to sort and never sorts in JavaScript', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    const hotSpots = vi.fn(async () => result([hot(2), hot(1)]));
    await mount(mod, { hotSpots });
    await until(() => text().includes('Type2.Run'));
    const head = [...el.querySelectorAll('button.kp-th')].find((b) => b.textContent?.startsWith('Total'))!;
    await act(async () => { (head as HTMLElement).click(); });
    await until(() => hotSpots.mock.calls.some((c) => (c as unknown as [{ sort: { key: string } }])[0].sort.key === 'inclusive'));
    expect(hotSpots.mock.calls.some((c) => (c as unknown as [{ sort: { key: string } }])[0].sort.key === 'inclusive')).toBe(true);
    // rows keep the host's order
    expect([...el.querySelectorAll('.kp-m-name')].map((n) => n.textContent).slice(0, 2)).toEqual(['Type2.Run', 'Type1.Run']);
  });

  it('compares two recordings with signed, labelled change chips', async () => {
    const mod = await import('@/features/profiler/views/cpu/HotSpotsView');
    const d = (key: string, delta: number, status: DiffRow['status'] = 'both'): DiffRow => ({ key, method: method(1, key), status, selfPercentBefore: 10, selfPercentNow: 10 + delta, deltaSelfPercent: delta, selfMsBefore: 1, selfMsNow: 2, totalPercentBefore: 1, totalPercentNow: 1, deltaTotalPercent: 0 });
    const diff = vi.fn(async (_baseline: string) => ({ ...result([d('Slower.Now', 30), d('Faster.Now', -20), d('Brand.New', 5, 'onlyNow')]), info: { baselineSessionId: 's0', baselineTotalMs: 100, baselineTotalSamples: 100, nowTotalMs: 120, nowTotalSamples: 120 } }));
    useCpuStore.setState({ compareId: 's0' });
    await mount(mod, { diff });
    await until(() => text().includes('Slower.Now'));
    const chips = [...el.querySelectorAll('.kp-delta')].map((c) => [c.getAttribute('data-tone'), c.textContent]);
    expect(chips[0]![0]).toBe('up');
    expect(chips[0]![1]).toContain('▲');
    expect(chips[0]![1]).toContain('+');
    expect(chips[1]![0]).toBe('down');
    expect(chips[1]![1]).toContain('▼');
    expect(text()).toContain('New');
    expect(text()).toContain('Comparing with “Before”');
    expect(diff.mock.calls[0]![0]).toBe('s0');
  });
});

describe('Call tree view', () => {
  const tree = {
    callTree: vi.fn(async (parent: number | null) => (parent === null ? result([crow(1, null, 1)]) : parent === 1 ? result([crow(2, 1, 0), crow(3, 1, 0)]) : result<CallTreeRow>([]))),
    hotPath: vi.fn(async () => result([crow(1, null, 1), crow(2, 1, 0)])),
    bottomUp: vi.fn(async () => result([crow(9, null, 0)])),
  };
  it('loads children lazily and expands the hot path in one click', async () => {
    const mod = await import('@/features/profiler/views/cpu/CallTreeView');
    await mount(mod, tree);
    await until(() => text().includes('Type1.Run'));
    expect(tree.callTree).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('Type2.Run');
    const btn = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Expand hot path')!;
    await act(async () => { btn.click(); });
    await until(() => text().includes('Type2.Run'));
    expect(text()).toContain('Type2.Run');
    expect(el.querySelector('[aria-selected=true]')?.textContent).toContain('Type2.Run');
    expect(useCpuStore.getState().selected?.methodId).toBe(2);
    expect(el.querySelector('nav')?.textContent).toContain('Type1.Run');
  });
  it('shows the empty state', async () => {
    const mod = await import('@/features/profiler/views/cpu/CallTreeView');
    await mount(mod, { callTree: async () => result<CallTreeRow>([]) });
    await until(() => text().includes('No samples here'));
    expect(text()).toContain('No samples here');
  });
  it('shows errors', async () => {
    const mod = await import('@/features/profiler/views/cpu/CallTreeView');
    await mount(mod, { callTree: async () => { throw new ProfilerError('E_BUSY', 'busy'); } });
    await until(() => el.querySelector('[role=alert]') !== null);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });
});

describe('Flame graph view', () => {
  const fr = (id: number, depth: number, start: number, width: number, name: string): FlameRow => ({ id, depth, startFraction: start, widthFraction: width, methodId: id, name, samples: 10, ms: 10, merged: 0, category: 'user', selfMs: 1 });
  it('renders one canvas with a text summary and a legend', async () => {
    const mod = await import('@/features/profiler/views/cpu/FlameGraphView');
    const flame = vi.fn(async () => result([fr(1, 0, 0, 1, 'Main'), fr(2, 1, 0, 0.5, 'Child')]));
    await mount(mod, { flame, resolveSymbols: async () => [] });
    await until(() => el.querySelector('canvas') !== null);
    const canvas = el.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-label')).toContain('2 boxes');
    expect(el.querySelectorAll('canvas').length).toBe(1);
    expect(text()).toContain('Your code');
    expect(flame).toHaveBeenCalledWith(null, 5000);
  });
  it('shows an empty state without drawing', async () => {
    const mod = await import('@/features/profiler/views/cpu/FlameGraphView');
    await mount(mod, { flame: async () => result<FlameRow>([]) });
    await until(() => text().includes('No samples here'));
    expect(el.querySelector('canvas')).toBeNull();
  });
});

describe('Callers & callees view', () => {
  it('asks to select a method first', async () => {
    const mod = await import('@/features/profiler/views/cpu/CallersView');
    await mount(mod, {});
    expect(text()).toContain('Select a method in Hot spots');
  });
  it('lists both sides with shares and navigates on double-click', async () => {
    const mod = await import('@/features/profiler/views/cpu/CallersView');
    const callers = vi.fn(async (_id: number) => result([{ ...crow(10, null, 0), inclusiveMs: 30 }, { ...crow(11, null, 0), inclusiveMs: 10 }]));
    const callees = vi.fn(async () => result([{ ...crow(20, null, 0), inclusiveMs: 20 }]));
    useCpuStore.setState({ selected: { methodId: 5, method: method(5, 'Target.Run'), totalMs: 40 } });
    await mount(mod, { callers, callees });
    await until(() => text().includes('Type10.Run'));
    expect(text()).toContain('Called by');
    expect(text()).toContain('Type20.Run');
    const item = [...el.querySelectorAll('.kp-cc-item')].find((n) => n.textContent?.includes('Type10.Run'))!;
    await act(async () => { item.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(useCpuStore.getState().selected?.methodId).toBe(10);
    await until(() => callers.mock.calls.length > 1);
    expect(callers.mock.calls.at(-1)![0]).toBe(10);
  });
});

describe('Threads view', () => {
  const th = (id: number, extra: Partial<ThreadRow> = {}): ThreadRow => ({ threadId: id, role: 'Thread pool worker', isUi: false, uiConfidence: null, isThreadPool: true, isMain: false, startMs: 0, endMs: 100, samples: 100, waitSamples: 20, nativeSamples: 0, idleSamples: 0, ms: 100, runningMs: 70, ...extra });
  it('highlights the UI thread first, explains why it matters, and filters on click', async () => {
    const { ThreadsPanel } = await import('@/features/profiler/views/cpu/ThreadsView');
    await mount({ default: ThreadsPanel }, { threads: async () => result([th(2), th(1, { role: 'UI thread', isUi: true, isThreadPool: false, uiConfidence: 'high' })]) });
    await until(() => text().includes('UI thread'));
    const rows = [...el.querySelectorAll('.vrow')];
    expect(rows[0]!.textContent).toContain('UI thread');
    expect(rows[0]!.querySelector('[data-ui]')).not.toBeNull();
    expect(text()).toContain('draws the window');
    expect(rows[0]!.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('Running 70');
    await act(async () => { (rows[1]!.querySelector('.kp-thr') as HTMLElement).click(); });
    expect(useCpuStore.getState().threads).toEqual([2]);
  });
  it('says so when there are no threads', async () => {
    const { ThreadsPanel } = await import('@/features/profiler/views/cpu/ThreadsView');
    await mount({ default: ThreadsPanel }, { threads: async () => result<ThreadRow>([]) });
    await until(() => text().includes('No threads were recorded'));
    expect(text()).toContain('No threads were recorded');
  });
});
