import { describe, expect, it } from 'vitest';
import type { GcEvent, GcInfo, HeapDiffRow, HeapTypeRow, LevelSeries, PathGroup, PathHop } from '@/features/profiler/host/protocol';
import {
  binPauses, diffRowModel, formatBytes, gcChips, genMix, histogramBars, lastFragmentationPercent, percentile, signedBytes, signedCount, sliceBar, spaced, splitType, stackSeries, toneOf, topDiffHeadline, typeRowModel,
} from '@/features/profiler/memory/memLogic';
import { buildChain, codeTargets, declarationPattern, orderGroups, pathToText, tabLabel } from '@/features/profiler/memory/pathModel';
import { FIX, nearestByTime, overlappingGc, sortFreezes, stackFrames } from '@/features/profiler/runtime/freezeLogic';
import type { FreezeRow, MarkerRow } from '@/features/profiler/host/protocol';

const typeRow = (over: Partial<HeapTypeRow> = {}): HeapTypeRow => ({ typeId: 1, type: 'My.App.LeakItem', module: 'App', count: 10_000, bytes: 480_000, percent: 12.34, generations: [0, 0, 8000, 2000, 0], isArray: false, isValueType: false, isUserType: true, ...over });
const diffRow = (over: Partial<HeapDiffRow> = {}): HeapDiffRow => ({ type: 'My.App.LeakItem', module: 'App', countA: 0, countB: 10_000, deltaCount: 10_000, bytesA: 0, bytesB: 480_000, deltaBytes: 480_000, isUserType: true, ...over });
const info = (over: Partial<GcInfo> = {}): GcInfo => ({ count: 10, gen0: 8, gen1: 1, gen2: 1, induced: 0, totalPauseMs: 20, p50PauseMs: 1, p95PauseMs: 5, maxPauseMs: 10, timeInGcPercent: 1, maxHeapBytes: null, committedBytes: null, pauseHistogram: [], ...over });

describe('numbers and names', () => {
  it('formats counts with thin spaces and binary units', () => {
    expect(spaced(10000)).toBe('10 000');
    expect(spaced(-1234567)).toBe('−1 234 567');
    expect(formatBytes(480_000)).toBe('469 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(signedCount(0)).toBe('±0');
    expect(signedCount(1200)).toBe('+1 200');
    expect(signedBytes(-2048)).toBe('−2 KB');
  });
  it('splits type names without tearing generics apart', () => {
    expect(splitType('My.App.LeakItem')).toEqual({ namespace: 'My.App', name: 'LeakItem' });
    expect(splitType('Plain')).toEqual({ namespace: '', name: 'Plain' });
    expect(splitType('System.Collections.Generic.List`1[[My.App.Item, App, Version=1.0.0.0]]').namespace).toBe('System.Collections.Generic');
    expect(splitType('System.Byte[]')).toEqual({ namespace: 'System', name: 'Byte[]' });
  });
});

describe('type table model', () => {
  it('turns a row into display text with a generation mix that sums to 1', () => {
    const m = typeRowModel(typeRow());
    expect(m.name).toBe('LeakItem');
    expect(m.count).toBe('10 000');
    expect(m.percent).toBe('12.3 %');
    expect(m.mix.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(m.mixText).toContain('Gen 2 80 %');
    expect(m.mixText).toContain('LOH 20 %');
    expect(typeRowModel(typeRow({ percent: 0.04 })).percent).toBe('< 0.1 %');
  });
  it('genMix handles empty and missing entries', () => {
    expect(genMix([])).toEqual([0, 0, 0, 0, 0]);
    expect(genMix([1, 1]).slice(0, 2)).toEqual([0.5, 0.5]);
  });
});

describe('diff headline', () => {
  it('writes the one-line headline of the biggest own-code growth', () => {
    expect(topDiffHeadline([diffRow(), diffRow({ type: 'System.String', isUserType: false, deltaBytes: 9_000_000, deltaCount: 5 })])).toBe('`My.App.LeakItem` is new: 10 000 objects (+469 KB)');
    expect(topDiffHeadline([diffRow({ countA: 5, countB: 10_005 })])).toBe('`My.App.LeakItem` grew by 10 000 objects (+469 KB)');
    expect(topDiffHeadline([diffRow({ deltaCount: -3, deltaBytes: -100 })])).toBeNull();
    expect(topDiffHeadline([])).toBeNull();
  });
  it('marks growth up and shrink down', () => {
    expect(diffRowModel(diffRow()).tone).toBe('up');
    expect(diffRowModel(diffRow({ deltaCount: -1, deltaBytes: -5 })).tone).toBe('down');
    expect(diffRowModel(diffRow({ deltaCount: 0, deltaBytes: 0 })).tone).toBe('same');
  });
});

describe('GC status thresholds', () => {
  it('maps a value to ok / warn / bad', () => {
    expect(toneOf(2, [3, 10])).toBe('ok');
    expect(toneOf(3, [3, 10])).toBe('ok');
    expect(toneOf(3.1, [3, 10])).toBe('warn');
    expect(toneOf(10.1, [3, 10])).toBe('bad');
  });
  it('is healthy when everything is under the limits', () => {
    const r = gcChips(info(), 60_000);
    expect(r.overall).toBe('ok');
    expect(r.chips.map((c) => c.id)).toEqual(['share', 'pause', 'gen2', 'induced']);
  });
  it('one bad number makes the whole page a problem; forced GCs only warn', () => {
    expect(gcChips(info({ maxPauseMs: 150 }), 60_000).overall).toBe('bad');
    expect(gcChips(info({ timeInGcPercent: 6 }), 60_000).overall).toBe('warn');
    expect(gcChips(info({ induced: 2 }), 60_000).overall).toBe('warn');
    expect(gcChips(info({ induced: 3 }), 60_000).overall).toBe('bad');
    expect(gcChips(info({ gen2: 10 }), 30_000).chips.find((c) => c.id === 'gen2')!.tone).toBe('bad');
  });
  it('leaves out what is not known', () => {
    expect(gcChips(info(), 0).chips.some((c) => c.id === 'gen2')).toBe(false);
    expect(gcChips(info(), 1000, 45).chips.find((c) => c.id === 'fragmentation')!.tone).toBe('bad');
  });
  it('reads fragmentation from the last event that has it', () => {
    const ev = (frag: number[] | null): GcEvent => ({ index: 1, generation: 2, reason: 'x', type: 'blocking', startMs: 0, durationMs: 1, pauseMs: 1, compacting: null, promotedBytes: null, heapBeforeBytes: null, heapAfterBytes: null, sizeBefore: null, sizeAfter: frag ? [100, 100, 0, 0, 0] : null, fragmentation: frag });
    expect(lastFragmentationPercent([ev([10, 10, 0, 0, 0]), ev(null)])).toBe(10);
    expect(lastFragmentationPercent([ev(null)])).toBeNull();
  });
});

describe('histogram and series', () => {
  it('bins pauses and makes bars relative to the tallest', () => {
    const bins = binPauses([0.5, 0.7, 3, 7, 70, 300], [1, 5, 10, 50, 100, 250]);
    expect(bins.map((b) => b.count)).toEqual([2, 1, 1, 0, 1, 0, 1]);
    expect(bins[bins.length - 1]!.toMs).toBeNull();
    const bars = histogramBars(bins);
    expect(Math.max(...bars.map((b) => b.fraction))).toBe(1);
    expect(bars[0]!.label).toBe('< 1 ms');
    expect(bars[bars.length - 1]!.label).toBe('≥ 250 ms');
    expect(histogramBars([{ fromMs: 0, toMs: 1, count: 0 }])[0]!.fraction).toBe(0);
  });
  it('percentiles pick existing values', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(v, 50)).toBe(5);
    expect(percentile(v, 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
  });
  it('stacks layers cumulatively and keeps the raw values for the read-out', () => {
    const layer = (id: string, v: (number | null)[]): LevelSeries => ({ id, unit: 'bytes', label: id, estimate: false, t: [0, 1000, 2000], v });
    const r = stackSeries([layer('a', [1, 2, null]), layer('b', [10, 20, 30])]);
    expect(r.stacked.valueAt(1, 0)).toBe(11);
    expect(r.stacked.valueAt(1, 2)).toBe(30);
    expect(r.stacked.valueAt(0, 2)).toBeNaN();
    expect(r.raw.valueAt(1, 1)).toBe(20);
    expect(stackSeries([]).times).toEqual([]);
  });
  it('slice bar adds an "everything else" slice and ignores unusable totals', () => {
    const s = sliceBar([{ label: 'A', retainedBytes: 600 }, { label: 'B', retainedBytes: 100 }], 1000);
    expect(s.map((x) => x.label)).toEqual(['A', 'B', 'Everything else']);
    expect(s.reduce((a, b) => a + b.fraction, 0)).toBeCloseTo(1);
    expect(sliceBar([], 0)).toEqual([]);
  });
});

const hop = (type: string, over: Partial<PathHop> = {}): PathHop => ({ objectIndex: 1, address: '0x1', typeId: 1, type, field: null, index: null, shallowBytes: 24, retainedBytes: null, repeat: 1, ...over });
const group = (over: Partial<PathGroup> = {}): PathGroup => ({ signature: 's', count: 10_000, rootKind: 'static', root: 'static My.App.Bus._handlers', mayBeConservative: false, truncated: false, hops: [], friendlySteps: ['The static field `Bus._handlers` holds a list', 'which holds 10 000 LeakItem'], ...over });

describe('retention path model', () => {
  const g = group({
    hops: [
      hop('System.Collections.Generic.List`1[[My.App.Handler, App]]', { objectIndex: 1, field: '_handlers' }),
      hop('My.App.Handler[]', { objectIndex: 2, field: '_items' }),
      hop('My.App.Handler[]', { objectIndex: 3, index: 0 }),
      hop('My.App.LeakItem', { objectIndex: 4, index: 1, retainedBytes: 480_000 }),
    ],
  });
  it('starts with the root card and ends with the target hop', () => {
    const nodes = buildChain(g, true);
    expect(nodes[0]).toMatchObject({ kind: 'root', rootKind: 'static' });
    expect(nodes.length).toBe(5);
    const last = nodes[nodes.length - 1]!;
    expect(last.kind === 'hop' && last.last && last.keeps).toBe('469 KB');
  });
  it('folds long runs of collection internals in simple mode only', () => {
    const long = group({ hops: [hop('System.Collections.Generic.Dictionary`2+Entry[][[x]]', { objectIndex: 1 }), hop('System.Collections.Generic.Dictionary`2+Entry[][[x]]', { objectIndex: 2 }), hop('System.Collections.Generic.Dictionary`2+Entry[][[x]]', { objectIndex: 3 }), hop('My.App.Item', { objectIndex: 4 })] });
    expect(buildChain(long, true).some((n) => n.kind === 'collapsed')).toBe(false);
    const simple = buildChain(long, false);
    expect(simple.some((n) => n.kind === 'collapsed')).toBe(true);
    expect(simple.length).toBeLessThan(buildChain(long, true).length);
  });
  it('orders tabs shortest first, then by object count, and labels them', () => {
    const a = group({ signature: 'a', count: 5, hops: [hop('A'), hop('B'), hop('C')] });
    const b = group({ signature: 'b', count: 1, hops: [hop('A')] });
    const c = group({ signature: 'c', count: 9, hops: [hop('A')] });
    expect(orderGroups([a, b, c]).map((x) => x.signature)).toEqual(['c', 'b', 'a']);
    expect(tabLabel(c, 1)).toBe('Path 2 · 9 objects');
    expect(tabLabel(b, 0)).toBe('Path 1 · 1 object');
  });
  it('copies readable text and finds code targets', () => {
    const text = pathToText('My.App.LeakItem', g);
    expect(text).toContain('Why is My.App.LeakItem still alive?');
    expect(text).toContain('Root: Static field');
    expect(text).toContain('1. The static field');
    expect(codeTargets(g)[0]).toEqual({ type: 'List', field: '_items' });
    expect(codeTargets(g).some((t) => t.type === 'LeakItem' && t.field === null)).toBe(true);
    expect(declarationPattern('LeakItem', null)).toContain('LeakItem');
    expect(declarationPattern('X', 'a.b')).toContain('a\\.b');
  });
});

describe('freeze helpers', () => {
  const f = (id: number, startMs: number, durationMs: number, severity: FreezeRow['severity'] = 'freeze'): FreezeRow => ({ id, startMs, durationMs, resolutionMs: 1, threadId: 1, severity, kind: 'busy', confidence: 'high', suspected: true, ongoing: false, culprit: null, file: null, line: null, leaf: null, stack: [], samples: 10, gcPauseMs: 0, lockWaitMs: 0 });
  it('sorts longest first', () => {
    expect(sortFreezes([f(1, 0, 100), f(2, 500, 400, 'hang'), f(3, 900, 100, 'freeze')]).map((x) => x.id)).toEqual([2, 1, 3]);
  });
  it('finds overlapping GC pauses', () => {
    const gc = (startMs: number, durationMs: number): MarkerRow => ({ kind: 'gc', startMs, durationMs, count: 1, label: 'gc' });
    expect(overlappingGc({ startMs: 100, durationMs: 100 }, [gc(150, 10), gc(300, 10), gc(95, 10), { ...gc(150, 10), kind: 'exception' }])).toHaveLength(2);
  });
  it('picks the nearest row by time and has advice for every cause', () => {
    expect(nearestByTime([f(1, 0, 10), f(2, 1000, 10)], 900, (r) => r.startMs, (r) => r.durationMs)).toBe(1);
    expect(nearestByTime([], 1, () => 0, () => 0)).toBe(-1);
    for (const k of ['busy', 'sleep', 'syncOverAsync', 'syncIo', 'lock', 'gc', 'unknown'] as const) { expect(FIX[k].before.length).toBeGreaterThan(10); expect(FIX[k].after.length).toBeGreaterThan(10); }
    expect(FIX.busy.after).toContain('Task.Run');
    expect(FIX.lock.after).toContain('InvokeAsync');
    expect(FIX.unknown.after).toContain('Virtualiz');
  });
  it('hides framework frames unless asked', () => {
    const frames = [{ isUserCode: true, n: 1 }, { isUserCode: false, n: 2 }];
    expect(stackFrames(frames, false)).toHaveLength(1);
    expect(stackFrames(frames, true)).toHaveLength(2);
  });
});
