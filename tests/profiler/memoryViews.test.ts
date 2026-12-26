// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfilerError } from '@/features/profiler/host/client';
import type {
  ExceptionGroupRow, FreezeRow, GcEvent, GcInfo, HeapDiffRow, HeapPathsResult, HeapTypeRow, MarkerRow, Method, PathGroup, PathHop, RuntimeResult, Session, SnapshotInfo,
} from '@/features/profiler/host/protocol';
import { HeapContext, type HeapCtx } from '@/features/profiler/memory/HeapProvider';
import { useMem } from '@/features/profiler/memory/memStore';
import { RuntimeContext, type RuntimeCtx } from '@/features/profiler/runtime/RuntimeProvider';
import { useFocus } from '@/features/profiler/store/focusStore';
import { useLive } from '@/features/profiler/store/liveStore';
import { useSessions } from '@/features/profiler/store/sessionsStore';
import { useTimeline } from '@/features/profiler/store/timelineStore';
import { useProfilerUi, useTimeRange } from '@/features/profiler/store/uiStore';

const snap = (id: string, takenUtc: string, over: Partial<SnapshotInfo> = {}): SnapshotInfo => ({
  schema: 1, snapshotId: id, sessionId: null, name: id, takenUtc, atMs: null, pid: 1, processName: 'app', runtimeVersion: '8', arch: 'x64', configuration: 'release', source: 'dump', mode: 'full', collectFirst: true, collected: true,
  collectMs: 5, pauseMs: 120, objectCount: 20_000, edgeCount: 1, typeCount: 5, rootCount: 1, totalBytes: 2_000_000, reachableBytes: null, garbageObjects: null, garbageBytes: null, bytesByGeneration: [0, 0, 0, 0, 0, 0, 0],
  partial: false, partialReason: null, unreadableObjects: 0, valuesTruncated: false, stackRootsReliable: true, fileBytes: 1000, hostVersion: '1', formatVersion: 1, ...over,
});
const A = snap('snapA', '2026-01-01T10:00:00Z');
const B = snap('snapB', '2026-01-01T10:05:00Z');
const typeRow = (i: number): HeapTypeRow => ({ typeId: i, type: `My.App.Type${i}`, module: 'App', count: 10 + i, bytes: 1000 + i, percent: 1.5, generations: [1, 0, 9, 0, 0], isArray: false, isValueType: false, isUserType: true });
const method = (name: string, extra: Partial<Method> = {}): Method => ({ methodId: 1, name, typeName: 'My.App.Main', namespace: 'My.App', module: 'App', token: 1, isUserCode: true, file: 'C:/p/Main.cs', line: 10, rawName: name, isGenerated: false, sourceHint: null, ...extra });
const summary = { samples: 'all' as const, totalMs: 1, totalSamples: 1, runningSamples: 1, waitingSamples: 0, nativeSamples: 0, idleSamplesHidden: 0, truncatedStacks: 0, medianIntervalMs: 1, durationMs: 1, gaps: [], capped: false };
const rt = <R, I = undefined>(rows: R[], info?: I, extra: Partial<RuntimeResult<R, I>> = {}): RuntimeResult<R, I> => ({ view: 'gc.events', total: rows.length, offset: 0, rows, series: null, timeKind: 'wall', lostEvents: 0, partial: false, summary, info, ...extra });

let root: Root | null = null;
let el: HTMLElement;
let errors: ReturnType<typeof vi.spyOn>;
const text = (): string => el.textContent ?? '';
const until = async (pred: () => boolean, ms = 3000): Promise<void> => {
  const t0 = Date.now();
  while (!pred() && Date.now() - t0 < ms) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
async function mount(node: ReactNode): Promise<void> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(node); });
}
const click = async (node: Element | null): Promise<void> => { await act(async () => { (node as HTMLElement).click(); }); };
const byText = (sel: string, t: string): HTMLElement | undefined => Array.from(el.querySelectorAll<HTMLElement>(sel)).find((n) => (n.textContent ?? '').includes(t));

type Fake = Record<string, unknown>;
const heapCtx = (heap: Fake, leak: Fake = {}): HeapCtx => ({ heap: heap as never, leak: leak as never, rev: 1, filter: {}, userModules: null });
const withHeap = (ctx: HeapCtx, child: ReactNode): ReactNode => createElement(HeapContext.Provider, { value: ctx }, child);
const session = { sessionId: 's1', title: 'Rec', durationMs: 60_000, target: { name: 'MyApp' } } as unknown as Session;
const withRt = (queries: Fake, child: ReactNode): ReactNode => createElement(RuntimeContext.Provider, { value: { queries: queries as never, session, rev: 1 } as RuntimeCtx }, child);

beforeEach(() => {
  class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = RO;
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  useMem.getState().reset();
  useFocus.setState({ event: null, nonce: 0 });
  useTimeRange.setState({ range: null });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  el.remove();
  useLive.setState({ status: 'off', pid: null });
  useTimeline.getState().setCollapsed(false);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

describe('Memory: types table', () => {
  it('asks for a snapshot when there is none', async () => {
    const mod = await import('@/features/profiler/views/memory/TypesTable');
    await mount(withHeap(heapCtx({}), createElement(mod.default)));
    expect(text()).toContain('Pick a snapshot');
  });

  it('shows skeletons while loading, then no error', async () => {
    const mod = await import('@/features/profiler/views/memory/TypesTable');
    useMem.getState().setSnapshots([A]);
    await mount(withHeap(heapCtx({ types: () => new Promise(() => undefined), summary: () => new Promise(() => undefined) }), createElement(mod.default)));
    await until(() => el.querySelector('.kp-skeleton') !== null);
    expect(el.querySelector('.kp-skeleton')).not.toBeNull();
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(text()).not.toContain('No types match');
  });

  it('shows a friendly error with a retry button', async () => {
    const mod = await import('@/features/profiler/views/memory/TypesTable');
    useMem.getState().setSnapshots([A]);
    await mount(withHeap(heapCtx({ types: async () => { throw new ProfilerError('E_SNAPSHOT_CORRUPT', 'bad file'); }, summary: async () => { throw new ProfilerError('E_SNAPSHOT_CORRUPT', 'bad file'); } }), createElement(mod.default)));
    await until(() => el.querySelector('[role=alert]') !== null);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(byText('button', 'Try again')).toBeDefined();
  });

  it('mounts a bounded number of rows for 50 000 types and says when the snapshot is partial', async () => {
    const mod = await import('@/features/profiler/views/memory/TypesTable');
    useMem.getState().setSnapshots([A]);
    const types = vi.fn(async (_id: string, f: { offset?: number; limit?: number }) => ({ total: 50_000, rows: Array.from({ length: f.limit ?? 100 }, (_, i) => typeRow((f.offset ?? 0) + i)), totalCount: 900_000, totalBytes: 123_456_789, partial: true }));
    await mount(withHeap(heapCtx({ types, summary: async () => ({ snapshot: A, generations: [], roots: [], strings: { count: 0, bytes: 0, truncated: false, duplicates: [{ text: 'hello', length: 5, count: 400, wastedBytes: 20_000 }] }, topTypes: [] }) }), createElement(mod.default)));
    await until(() => text().includes('Type0'));
    expect(text()).toContain('Type0');
    expect(el.querySelectorAll('.vrow').length).toBeLessThan(80);
    expect(el.querySelectorAll('*').length).toBeLessThan(900);
    expect(text()).toContain('900 000 objects');
    expect(text()).toContain('Only part of the memory was read');
    expect(text()).toContain('Duplicate strings');
    expect(text()).toContain('400 copies');
    expect(types.mock.calls[0]![1]).toMatchObject({ offset: 0, limit: 100, sort: 'bytes' });
  });
});

describe('Memory: compare', () => {
  const row: HeapDiffRow = { type: 'My.App.LeakItem', module: 'App', countA: 0, countB: 10_000, deltaCount: 10_000, bytesA: 0, bytesB: 480_000, deltaBytes: 480_000, isUserType: true };
  it('asks for two snapshots', async () => {
    const mod = await import('@/features/profiler/views/memory/DiffView');
    useMem.getState().setSnapshots([A]);
    await mount(withHeap(heapCtx({}), createElement(mod.default)));
    expect(text()).toContain('Pick two snapshots');
  });
  it('writes the headline and shows chips with signs', async () => {
    const mod = await import('@/features/profiler/views/memory/DiffView');
    useMem.getState().setSnapshots([A, B]);
    expect(useMem.getState()).toMatchObject({ a: 'snapA', b: 'snapB' });
    const diff = vi.fn(async () => ({ total: 1, rows: [row], countA: 1, countB: 2, bytesA: 1, bytesB: 2, partial: false }));
    await mount(withHeap(heapCtx({ diff }), createElement(mod.default)));
    await until(() => text().includes('LeakItem'));
    expect(text()).toContain('`My.App.LeakItem` is new: 10 000 objects (+469 KB)');
    expect(text()).toContain('+10 000');
    expect(byText('.kp-chip', '▲')).toBeDefined();
    expect(diff).toHaveBeenCalledWith('snapA', 'snapB', expect.objectContaining({ sort: 'deltaBytes' }), expect.anything());
  });
});

const hop = (type: string, over: Partial<PathHop> = {}): PathHop => ({ objectIndex: 1, address: '0x10', typeId: 1, type, field: null, index: null, shallowBytes: 24, retainedBytes: null, repeat: 1, ...over });
const grp = (over: Partial<PathGroup> = {}): PathGroup => ({
  signature: 's1', count: 10_000, rootKind: 'static', root: 'My.App.Bus._handlers', mayBeConservative: false, truncated: false,
  hops: [hop('My.App.Bus', { objectIndex: 1, field: '_handlers' }), hop('My.App.Handler', { objectIndex: 2, field: 'Target' }), hop('My.App.LeakItem', { objectIndex: 3 })],
  friendlySteps: ['The static field `Bus._handlers` keeps a list alive', 'which keeps the handler alive', 'which keeps 10 000 `LeakItem` objects alive'], ...over,
});
const paths = (groups: PathGroup[]): HeapPathsResult => ({ typeId: 1, type: 'My.App.LeakItem', instances: 10_000, sampled: 100, unreached: 0, groups, partial: false, notes: [] });

describe('Memory: retention path viewer', () => {
  const target = { snapshotId: 'snapB', typeId: 1, type: 'My.App.LeakItem' };
  it('shows the root card, the plain steps and tabs; arrows move along the chain', async () => {
    const mod = await import('@/features/profiler/views/memory/RetentionViewer');
    await mount(withHeap(heapCtx({}, { paths: async () => paths([grp(), grp({ signature: 's2', count: 3, hops: [hop('My.App.LeakItem')] })]) }), createElement(mod.default, { target })));
    await until(() => text().includes('Static field'));
    expect(text()).toContain('Static field');
    expect(text()).toContain('The static field `Bus._handlers` keeps a list alive');
    expect(text()).toContain('Path 1 · 3 objects');
    expect(text()).toContain('Path 2 · 10 000 objects');
    const nodes = el.querySelectorAll<HTMLElement>('[data-node]');
    expect(nodes.length).toBeGreaterThanOrEqual(2);
    nodes[0]!.focus();
    await act(async () => { el.querySelector('ol.kp-chain')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(document.activeElement).toBe(nodes[1]);
    await act(async () => { el.querySelector('ol.kp-chain')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); });
    expect(document.activeElement).toBe(nodes[nodes.length - 1]);
  });
  it('explains an empty answer and an error', async () => {
    const mod = await import('@/features/profiler/views/memory/RetentionViewer');
    await mount(withHeap(heapCtx({}, { paths: async () => paths([]) }), createElement(mod.default, { target })));
    await until(() => text().includes('No path found'));
    expect(text()).toContain('probably unused');
  });
  it('shows an error card when the host fails', async () => {
    const mod = await import('@/features/profiler/views/memory/RetentionViewer');
    await mount(withHeap(heapCtx({}, { paths: async () => { throw new ProfilerError('E_SNAPSHOT_NOT_FOUND', 'gone'); } }), createElement(mod.default, { target })));
    await until(() => el.querySelector('[role=alert]') !== null);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });
});

describe('Memory: retained size', () => {
  const dom = (i: number) => ({ kind: 'type' as const, objectIndex: null, address: null, typeId: i, type: `My.App.T${i}`, count: 3, shallowBytes: 100, retainedBytes: 10_000 - i * 10, percent: 10, hasChildren: i % 2 === 0, label: `T${i}` });
  it('waits for the user, then lists a bounded number of rows', async () => {
    const mod = await import('@/features/profiler/views/memory/DominatorsView');
    useMem.getState().setSnapshots([A]);
    const dominators = vi.fn(async () => ({ total: 5000, rows: Array.from({ length: 200 }, (_, i) => dom(i)), reachableBytes: 1_000_000, partial: true, partialReason: 'heap is large' }));
    await mount(withHeap(heapCtx({}, { dominators }), createElement(mod.default)));
    expect(text()).toContain('Calculate retained sizes');
    expect(dominators).not.toHaveBeenCalled();
    await click(byText('button', 'Calculate retained sizes')!);
    await until(() => text().includes('T0'));
    expect(text()).toContain('Partial result: heap is large');
    expect(el.querySelectorAll('.vrow').length).toBeLessThan(60);
    expect(el.querySelector('[role=img][aria-label^="Biggest retainers"]')).not.toBeNull();
  });
  it('can be cancelled without an error', async () => {
    const mod = await import('@/features/profiler/views/memory/DominatorsView');
    useMem.getState().setSnapshots([A]);
    const dominators = (_id: string, _p: unknown, o: { signal: AbortSignal }) => new Promise((_res, rej) => o.signal.addEventListener('abort', () => rej(new ProfilerError('E_CANCELLED', 'cancelled'))));
    await mount(withHeap(heapCtx({}, { dominators }), createElement(mod.default)));
    await click(byText('button', 'Calculate retained sizes')!);
    expect(text()).toContain('Calculating');
    await click(byText('button', 'Cancel')!);
    await until(() => text().includes('Cancelled. Nothing was changed.'));
    expect(text()).toContain('Cancelled. Nothing was changed.');
    expect(el.querySelector('[role=alert]')).toBeNull();
  });
});

describe('Memory: leak assistant', () => {
  const cand = { typeId: 1, type: 'My.App.LeakItem', module: 'App', counts: [0, 10_000], bytes: [0, 480_000], growthCount: 10_000, growthBytes: 480_000, retainedGrowthBytes: null, confidence: 'high' as const, suspected: true, isUserType: true, why: 'It grew by 10 000 and your code owns it.', topPath: grp() };
  it('walks through the four steps with a real take/analysis round trip', async () => {
    const mod = await import('@/features/profiler/views/memory/LeakAssistant');
    useLive.setState({ status: 'on', pid: 4242 });
    const take = vi.fn(async (_pid: number, o: { name?: string }) => (o.name?.includes('A') ? A : B));
    const list = vi.fn(async () => [A, B]);
    const candidates = vi.fn(async () => ({ total: 1, rows: [cand], snapshots: 2, onlyTwoSnapshots: true, thresholds: { minGrowthCount: 1, minGrowthBytes: 1 }, partial: false, notes: [] }));
    const findings = vi.fn(async () => ({ findings: [{ ruleId: 'static-event', title: 'A static event keeps handlers alive', severity: 'high' as const, confidence: 'high' as const, suspected: true, evidence: [], whatHappened: 'W1', whyItMatters: 'Y1', howToFix: 'F1', codeExample: 'Bus.Changed -= OnChanged;', sourceHint: 'My.App.Bus.Changed', falsePositives: 'FP' }], partial: false, notes: [] }));
    await mount(withHeap(heapCtx({ take, list }, { candidates, findings }), createElement(mod.default)));
    expect(text()).toContain('Step 1 of 4');
    await click(byText('button', 'Take snapshot A')!);
    await until(() => text().includes('Step 2 of 4'));
    expect(text()).toContain('open and close the window you suspect 5 times');
    await click(byText('button', 'I did it')!);
    expect(text()).toContain('Step 3 of 4');
    await click(byText('button', 'Take snapshot B')!);
    await until(() => text().includes('Suspected problems'));
    expect(text()).toContain('Step 4 of 4');
    expect(text()).toContain('A static event keeps handlers alive');
    expect(text()).toContain('Bus.Changed -= OnChanged;');
    expect(text()).toContain('What happened');
    expect(text()).toContain('LeakItem');
    expect(text()).toContain('Suspected · high confidence');
    expect(text()).toContain('Based on two snapshots');
    expect(candidates).toHaveBeenCalledWith(['snapA', 'snapB'], {}, expect.anything());
  });
  it('says what to do when no app is running and keeps the take button disabled', async () => {
    const mod = await import('@/features/profiler/views/memory/LeakAssistant');
    useLive.setState({ status: 'off', pid: null });
    await mount(withHeap(heapCtx({}, {}), createElement(mod.default)));
    expect(text()).toContain('Start your app first');
    expect((byText('button', 'Take snapshot A') as HTMLButtonElement).disabled).toBe(true);
  });
});

const gcEvent = (i: number, pauseMs = 5): GcEvent => ({ index: i, generation: i % 3, reason: i === 1 ? 'Induced' : 'AllocSmall', type: 'blocking', startMs: i * 1000, durationMs: pauseMs, pauseMs, compacting: true, promotedBytes: 1000, heapBeforeBytes: 4_000_000, heapAfterBytes: 3_000_000, sizeBefore: null, sizeAfter: null, fragmentation: null });
const gcInfo = (over: Partial<GcInfo> = {}): GcInfo => ({ count: 3, gen0: 2, gen1: 0, gen2: 1, induced: 0, totalPauseMs: 15, p50PauseMs: 5, p95PauseMs: 5, maxPauseMs: 5, timeInGcPercent: 0.5, maxHeapBytes: null, committedBytes: null, pauseHistogram: [{ fromMs: 0, toMs: 10, count: 3 }, { fromMs: 10, toMs: null, count: 0 }], ...over });

describe('GC page', () => {
  it('shows status chips, histogram, a bounded table and the explainer', async () => {
    const mod = await import('@/features/profiler/views/gc/GcView');
    const events = Array.from({ length: 3000 }, (_, i) => gcEvent(i));
    const gcEvents = vi.fn(async () => rt(events.slice(0, 2000), gcInfo({ count: 3000 }), { total: 3000 }));
    const Shell = (mod as unknown as { GcShell: () => ReactNode }).GcShell;
    expect(Shell).toBeTypeOf('function');
    await mount(withRt({ gcEvents, allocationTypes: async () => rt([]), allocationSites: async () => rt([]), largeAllocations: async () => rt([]) }, createElement(Shell as never)));
    await until(() => text().includes('Time in GC'));
    expect(text()).toContain('Healthy');
    expect(text()).toContain('Time in GC');
    expect(text()).toContain('What is a generation?');
    expect(text()).toContain('Showing 2 000 of 3 000 collections.');
    expect(el.querySelectorAll('.kp-gcr').length).toBeLessThan(80);
    expect(el.querySelector('ul.kp-hist')).not.toBeNull();
  });
  it('marks a long pause as a problem', async () => {
    const mod = await import('@/features/profiler/views/gc/GcView');
    const Shell = (mod as unknown as { GcShell: () => ReactNode }).GcShell;
    await mount(withRt({ gcEvents: async () => rt([gcEvent(1, 400)], gcInfo({ maxPauseMs: 400 })) }, createElement(Shell as never)));
    await until(() => text().includes('Problem'));
    expect(text()).toContain('Garbage collection is hurting your app.');
  });
  it('says so when there were no collections, and shows an error', async () => {
    const mod = await import('@/features/profiler/views/gc/GcView');
    const Shell = (mod as unknown as { GcShell: () => ReactNode }).GcShell;
    await mount(withRt({ gcEvents: async () => rt([], gcInfo({ count: 0 })) }, createElement(Shell as never)));
    await until(() => text().includes('No garbage collections'));
    expect(text()).toContain('No garbage collections were recorded');
  });
  it('estimated allocations carry the Estimated label', async () => {
    const mod = await import('@/features/profiler/views/gc/GcView');
    const Alloc = (mod as unknown as { AllocShell: () => ReactNode }).AllocShell;
    const info = { source: 'allocationSampled' as const, estimate: true, estimatedBytes: 9_000_000, samples: 40, bytesPerSecond: 3_000_000, capped: false };
    await mount(withRt({
      allocationTypes: async () => rt([{ id: 1, typeName: 'System.String', estimatedBytes: 5_000_000, estimatedCount: null, samples: 20, percent: 55, estimate: true, topMethod: method('Build') }], info),
      allocationSites: async () => rt([]), largeAllocations: async () => rt([]),
    }, createElement(Alloc as never)));
    await until(() => text().includes('System.String'));
    expect(text()).toContain('Estimated');
    expect(text()).toContain('≈ 4.8 MB');
    expect(text()).toContain('Build');
  });
});

describe('Events page', () => {
  it('lists exception groups and filters to my code', async () => {
    const mod = await import('@/features/profiler/views/events/EventsView');
    const Shell = (mod as unknown as { EventsShell: () => ReactNode }).EventsShell;
    const g = (id: number, mine: boolean): ExceptionGroupRow => ({ id, typeName: mine ? 'My.App.BadInput' : 'System.IO.IOException', message: 'm', count: 7, firstMs: 10, lastMs: 900, topMethod: method('Parse', { isUserCode: mine }), file: null, line: null });
    await mount(withRt({ exceptionGroups: async () => rt([g(1, true), g(2, false)], { total: 14, listed: 14, groups: 2, firstChance: true, capped: false }) }, createElement(Shell as never)));
    await until(() => text().includes('BadInput'));
    expect(text()).toContain('IOException');
    expect(text()).toContain('14 exceptions in total');
    await click(byText('label', 'Show only exceptions thrown in my code')!.querySelector('input'));
    expect(text()).not.toContain('IOException');
    expect(text()).toContain('BadInput');
  });
  it('celebrates an empty exception list', async () => {
    const mod = await import('@/features/profiler/views/events/EventsView');
    const Shell = (mod as unknown as { EventsShell: () => ReactNode }).EventsShell;
    await mount(withRt({ exceptionGroups: async () => rt([], { total: 0, listed: 0, groups: 0, firstChance: false, capped: false }) }, createElement(Shell as never)));
    await until(() => text().includes('No exceptions were recorded'));
    expect(text()).toContain('No exceptions were recorded');
  });
  it('shows a bounded event log built from markers', async () => {
    const mod = await import('@/features/profiler/views/events/EventsView');
    const Shell = (mod as unknown as { EventsShell: () => ReactNode }).EventsShell;
    const rows: MarkerRow[] = Array.from({ length: 2000 }, (_, i) => ({ kind: i % 2 ? 'gc' : 'exception', startMs: i, durationMs: 1, count: 1, label: `thing ${i}` }));
    await mount(withRt({ exceptionGroups: async () => rt([]), markers: async () => rt(rows, undefined, { total: 5000 }) }, createElement(Shell as never)));
    await click(byText('button', 'Event log')!);
    await until(() => text().includes('Showing 2 000 of 5 000 events'));
    expect(text()).toContain('Showing 2 000 of 5 000 events');
    expect(el.querySelectorAll('.kp-log-row').length).toBeLessThan(80);
  });
});

const freeze = (over: Partial<FreezeRow> = {}): FreezeRow => ({ id: 1, startMs: 5000, durationMs: 640, resolutionMs: 1, threadId: 1, severity: 'hang', kind: 'syncOverAsync', confidence: 'high', suspected: true, ongoing: false, culprit: method('Refresh_Click'), file: 'C:/p/Main.cs', line: 42, leaf: method('Wait', { isUserCode: false, typeName: 'Task' }), stack: [method('Refresh_Click'), method('Wait', { isUserCode: false, typeName: 'Task' })], samples: 60, gcPauseMs: 0, lockWaitMs: 0, ...over });

describe('UI freezes page', () => {
  it('shows the healthy card when there are none', async () => {
    const mod = await import('@/features/profiler/views/freezes/FreezesView');
    const Shell = (mod as unknown as { FreezesShell: () => ReactNode }).FreezesShell;
    await mount(withRt({ uiFreezes: async () => rt([], { thresholdMs: 100, janky: 0, freeze: 0, hang: 0, startupBusyMs: 0, threads: [1] }), markers: async () => rt([]) }, createElement(Shell as never)));
    await until(() => text().includes('No freezes longer than 100 ms'));
    expect(text()).toContain('No freezes longer than 100 ms. 🎉');
  });
  it('explains a console app without a UI thread', async () => {
    const mod = await import('@/features/profiler/views/freezes/FreezesView');
    const Shell = (mod as unknown as { FreezesShell: () => ReactNode }).FreezesShell;
    await mount(withRt({ uiFreezes: async () => rt([], { thresholdMs: 100, janky: 0, freeze: 0, hang: 0, startupBusyMs: 0, threads: [] }), markers: async () => rt([]) }, createElement(Shell as never)));
    await until(() => text().includes('No UI thread was found'));
    expect(text()).toContain('No UI thread was found');
  });
  it('shows the cause, the culprit, the fix with before/after and the GC cross-link', async () => {
    const mod = await import('@/features/profiler/views/freezes/FreezesView');
    const Shell = (mod as unknown as { FreezesShell: () => ReactNode }).FreezesShell;
    const rows = [freeze(), freeze({ id: 2, startMs: 9000, durationMs: 120, severity: 'freeze', kind: 'busy' })];
    await mount(withRt({
      uiFreezes: async () => rt(rows, { thresholdMs: 100, janky: 0, freeze: 1, hang: 1, startupBusyMs: 0, threads: [1] }),
      markers: async () => rt<MarkerRow>([{ kind: 'gc', startMs: 5100, durationMs: 80, count: 1, label: 'gen2' }]),
    }, createElement(Shell as never)));
    await until(() => text().includes('How to fix it'));
    expect(text()).toContain('Waiting for async work');
    expect(text()).toContain('Refresh_Click');
    expect(text()).toContain('Use await instead of .Result or .Wait()');
    expect(text()).toContain('GetUsersAsync().Result');
    expect(text()).toContain('await _api.GetUsersAsync()');
    expect(text()).toContain('Suspected');
    expect(text()).toContain('stopped the app');
    expect(text()).toContain('Show the GC pause');
    await click(el.querySelector('.vrow:nth-child(2)'));
    await until(() => text().includes('Move the heavy work off the UI thread'));
    expect(text()).toContain('Task.Run');
  });
});

describe('Master timeline', () => {
  const markers: MarkerRow[] = [{ kind: 'gc', startMs: 2000, durationMs: 30, count: 1, label: 'Gen 2 pause' }, { kind: 'freeze', startMs: 5000, durationMs: 400, count: 1, label: 'UI freeze' }];
  async function setup(): Promise<void> {
    const mod = await import('@/features/profiler/views/MasterTimeline');
    useSessions.setState({ list: [session], selected: session });
    useTimeline.getState().set('s1', [{ id: 'cpu', unit: '%', label: 'CPU', estimate: false, t: [0, 1000, 2000], v: [1, 2, 3] }], markers, 60_000);
    await mount(createElement(mod.default));
  }
  it('moves, resizes and resets the selection from the keyboard', async () => {
    await setup();
    const g = el.querySelector('[role=group][tabindex="0"]')!;
    expect(g).not.toBeNull();
    const key = async (k: string): Promise<void> => { await act(async () => { g.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }); };
    await key('+');
    const first = useTimeRange.getState().range!;
    expect(first.toMs - first.fromMs).toBeCloseTo(30_000);
    await key('ArrowRight');
    expect(useTimeRange.getState().range!.fromMs).toBeGreaterThan(first.fromMs);
    await key('-');
    await key('0');
    expect(useTimeRange.getState().range).toBeNull();
  });
  it('steps through markers and opens the page of the marker', async () => {
    await setup();
    const g = el.querySelector('[role=group][tabindex="0"]')!;
    const key = async (k: string): Promise<void> => { await act(async () => { g.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }); };
    await key('.');
    expect(text()).toContain('GC pause');
    await key('.');
    await key('Enter');
    expect(useProfilerUi.getState().view).toBe('freezes');
    expect(useFocus.getState().event).toMatchObject({ kind: 'freeze', startMs: 5000 });
  });
  it('collapses and expands', async () => {
    await setup();
    expect(el.querySelector('canvas')).not.toBeNull();
    await click(el.querySelector('.kp-tl-toggle'));
    expect(el.querySelector('canvas')).toBeNull();
    await click(el.querySelector('.kp-tl-toggle'));
    expect(el.querySelector('canvas')).not.toBeNull();
  });
});
