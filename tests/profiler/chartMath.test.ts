import { describe, expect, it } from 'vitest';
import {
  ArraySource, brushFromDrag, clampRange, downsampleMinMax, formatByUnit, formatClock, formatMB, formatMs, formatPercent, linearScale, moveRange, nearestIndex, niceCeil, pxToTime, sameRange,
  timeDomain, timeToPx, zoomRange,
} from '@/features/profiler/ui/kit/chartMath';

const src = (n: number, f: (i: number) => number): ArraySource => new ArraySource(Array.from({ length: n }, (_, i) => i * 1000), [Array.from({ length: n }, (_, i) => f(i))]);

describe('chart scaling', () => {
  it('rounds axis maxima up to 1, 2, 2.5, 5 × 10ⁿ', () => {
    expect([0, -3, NaN, 0.9, 1, 1.1, 2.2, 3, 7, 99, 101, 4200].map(niceCeil)).toEqual([1, 1, 1, 1, 1, 2, 2.5, 5, 10, 100, 200, 5000]);
  });
  it('maps linearly and survives a zero-width domain', () => {
    const s = linearScale(0, 10, 0, 100);
    expect([s(0), s(5), s(10)]).toEqual([0, 50, 100]);
    expect(linearScale(5, 5, 0, 100)(5)).toBe(50);
  });
  it('time domain of a source', () => {
    expect(timeDomain(src(0, () => 0))).toEqual({ from: 0, to: 1 });
    expect(timeDomain(src(4, () => 0))).toEqual({ from: 0, to: 3000 });
  });
});

describe('down-sampling', () => {
  it('keeps peaks: a single spike survives a 100x reduction', () => {
    const s = src(10_000, (i) => (i === 4321 ? 99 : 1));
    const t = new Float64Array(400); const v = new Float64Array(400);
    const n = downsampleMinMax(s, 0, 100, t, v);
    expect(n).toBeLessThanOrEqual(200);
    expect(Math.max(...Array.from(v.subarray(0, n)))).toBe(99);
    for (let i = 1; i < n; i++) expect(t[i]!).toBeGreaterThanOrEqual(t[i - 1]!);
  });
  it('copies small sources unchanged and writes NaN for gaps', () => {
    const s = new ArraySource([0, 1, 2], [[1, null, 3]]);
    const t = new Float64Array(8); const v = new Float64Array(8);
    expect(downsampleMinMax(s, 0, 100, t, v)).toBe(3);
    expect(Number.isNaN(v[1])).toBe(true);
  });
  it('never writes past the output buffers', () => {
    const t = new Float64Array(10); const v = new Float64Array(10);
    expect(downsampleMinMax(src(5000, (i) => i % 7), 0, 1000, t, v)).toBeLessThanOrEqual(10);
  });
  it('finds the nearest point', () => {
    const s = src(5, () => 0);
    expect([nearestIndex(s, -5), nearestIndex(s, 1400), nearestIndex(s, 1600), nearestIndex(s, 99999)]).toEqual([0, 1, 2, 4]);
    expect(nearestIndex(src(0, () => 0), 5)).toBe(-1);
  });
});

describe('brush', () => {
  const d = { from: 0, to: 10_000 };
  it('pixel ↔ time round-trips and clamps', () => {
    expect(pxToTime(150, 50, 200, d)).toBe(5000);
    expect(pxToTime(-100, 50, 200, d)).toBe(0);
    expect(pxToTime(9999, 50, 200, d)).toBe(10_000);
    expect(timeToPx(5000, 50, 200, d)).toBe(150);
  });
  it('a drag becomes a range in either direction; a click clears', () => {
    expect(brushFromDrag(50, 250, 50, 200, d)).toEqual({ fromMs: 0, toMs: 10_000 });
    expect(brushFromDrag(150, 100, 50, 200, d)).toEqual({ fromMs: 2500, toMs: 5000 });
    expect(brushFromDrag(100, 102, 50, 200, d)).toBeNull();
  });
  it('clamps, moves and zooms inside the domain', () => {
    expect(clampRange({ fromMs: -5, toMs: 20_000 }, d)).toEqual({ fromMs: 0, toMs: 10_000 });
    expect(clampRange({ fromMs: 20_000, toMs: 30_000 }, d)).toBeNull();
    expect(moveRange({ fromMs: 8000, toMs: 9000 }, 5000, d)).toEqual({ fromMs: 9000, toMs: 10_000 });
    expect(moveRange({ fromMs: 1000, toMs: 2000 }, -5000, d)).toEqual({ fromMs: 0, toMs: 1000 });
    expect(zoomRange({ fromMs: 2000, toMs: 6000 }, 0.5, d)).toEqual({ fromMs: 3000, toMs: 5000 });
    const tiny = zoomRange({ fromMs: 4000, toMs: 4100 }, 0.1, d, 100);
    expect(tiny.toMs - tiny.fromMs).toBe(100);
    expect(sameRange(null, null)).toBe(true);
    expect(sameRange({ fromMs: 1, toMs: 2 }, null)).toBe(false);
  });
});

describe('number formatting (UX_SPEC)', () => {
  it('uses ms below 1 s and seconds above', () => {
    expect([formatMs(0.5), formatMs(12), formatMs(999), formatMs(1500), formatMs(NaN)]).toEqual(['0.5 ms', '12 ms', '999 ms', '1.5 s', '—']);
  });
  it('MB with one decimal, percentages without decimals from 10 %', () => {
    expect([formatMB(1.5 * 1024 * 1024), formatMB(2048 * 1024 * 1024), formatPercent(3.14), formatPercent(42.4)]).toEqual(['1.5 MB', '2.0 GB', '3.1 %', '42 %']);
    expect(formatClock(75_000)).toBe('01:15');
    expect(formatByUnit(5, 'count/s')).toBe('5/s');
    expect(formatByUnit(50, '%')).toBe('50 %');
  });
});
