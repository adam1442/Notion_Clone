/**
 * Pure maths of the canvas charts (no DOM): scales, "nice" axis maxima, min/max down-sampling and the brush
 * (time-range selection). Everything here is unit-tested in tests/profiler/chartMath.test.ts.
 */
import type { TimeRange } from '../../host/protocol';

/** Anything that can feed a chart: a ring buffer or a fixed array. `i = 0` is the oldest point. */
export interface ChartSource {
  readonly length: number;
  timeAt(i: number): number;
  /** NaN = not available (the line breaks there). */
  valueAt(series: number, i: number): number;
}

/** A fixed (non-ring) source, built from the arrays of a `timeline.series` answer. */
export class ArraySource implements ChartSource {
  constructor(private readonly t: ArrayLike<number>, private readonly v: ReadonlyArray<ArrayLike<number | null>>) {}
  get length(): number { return this.t.length; }
  timeAt(i: number): number { return this.t[i] ?? NaN; }
  valueAt(series: number, i: number): number { const x = this.v[series]?.[i]; return x === null || x === undefined ? NaN : x; }
}

/** The smallest "round" number ≥ `x` (1, 2, 2.5, 5 × 10ⁿ). 0 or non-finite → 1. */
export function niceCeil(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 1;
  const exp = Math.floor(Math.log10(x));
  const base = 10 ** exp;
  const f = x / base;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * base;
}

/** Linear scale; a zero-width domain maps everything to the middle of the range. */
export function linearScale(d0: number, d1: number, r0: number, r1: number): (x: number) => number {
  const span = d1 - d0;
  if (!(span > 0)) return () => (r0 + r1) / 2;
  const k = (r1 - r0) / span;
  return (x) => r0 + (x - d0) * k;
}

export interface Domain { from: number; to: number }

/** Time domain of a source (first → last time). Empty → `{0, 1}`. */
export function timeDomain(src: ChartSource): Domain {
  if (src.length === 0) return { from: 0, to: 1 };
  const from = src.timeAt(0);
  const to = src.timeAt(src.length - 1);
  return to > from ? { from, to } : { from, to: from + 1 };
}

/** Largest finite value of the given series (0 when there is none). */
export function maxOf(src: ChartSource, series: readonly number[]): number {
  let m = 0;
  for (let i = 0; i < src.length; i++) for (const s of series) { const v = src.valueAt(s, i); if (v > m) m = v; }
  return m;
}

/**
 * Min/max down-sampling into at most `buckets` buckets of one series: the line keeps its peaks.
 * Writes into the preallocated output arrays (no allocation per frame). Returns the number of points written.
 */
export function downsampleMinMax(src: ChartSource, series: number, buckets: number, outT: Float64Array, outV: Float64Array): number {
  const n = src.length;
  if (n === 0 || buckets < 1) return 0;
  const cap = Math.min(buckets * 2, outT.length, outV.length);
  let w = 0;
  if (n <= buckets) {
    for (let i = 0; i < n && w < cap; i++) { outT[w] = src.timeAt(i); outV[w] = src.valueAt(series, i); w++; }
    return w;
  }
  const per = n / buckets;
  for (let b = 0; b < buckets && w + 1 < cap; b++) {
    const i0 = Math.floor(b * per);
    const i1 = Math.min(n, Math.floor((b + 1) * per));
    let lo = Infinity; let hi = -Infinity; let iLo = -1; let iHi = -1;
    for (let i = i0; i < i1; i++) {
      const v = src.valueAt(series, i);
      if (Number.isNaN(v)) continue;
      if (v < lo) { lo = v; iLo = i; }
      if (v > hi) { hi = v; iHi = i; }
    }
    if (iLo < 0) { outT[w] = src.timeAt(i0); outV[w] = NaN; w++; continue; }
    const first = iLo <= iHi ? iLo : iHi;
    const second = iLo <= iHi ? iHi : iLo;
    outT[w] = src.timeAt(first); outV[w] = src.valueAt(series, first); w++;
    if (second !== first) { outT[w] = src.timeAt(second); outV[w] = src.valueAt(series, second); w++; }
  }
  return w;
}

/** Index of the point whose time is closest to `t` (binary search; times ascend). -1 when empty. */
export function nearestIndex(src: ChartSource, t: number): number {
  let lo = 0; let hi = src.length - 1;
  if (hi < 0) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (src.timeAt(mid) < t) lo = mid + 1; else hi = mid;
  }
  if (lo > 0 && Math.abs(src.timeAt(lo - 1) - t) <= Math.abs(src.timeAt(lo) - t)) return lo - 1;
  return lo;
}

// ---------- brush ----------

export const MIN_BRUSH_PX = 4;

/** Pixel → time inside the plot area `[x0, x0 + width]`. */
export const pxToTime = (px: number, x0: number, width: number, d: Domain): number => d.from + Math.min(1, Math.max(0, (px - x0) / Math.max(1, width))) * (d.to - d.from);
export const timeToPx = (t: number, x0: number, width: number, d: Domain): number => x0 + ((t - d.from) / Math.max(1e-9, d.to - d.from)) * width;

/** A drag from `a` to `b` (pixels, any order) → a range in ms, or null when it is just a click (< 4 px). */
export function brushFromDrag(a: number, b: number, x0: number, width: number, d: Domain): TimeRange | null {
  if (Math.abs(b - a) < MIN_BRUSH_PX) return null;
  const t1 = pxToTime(Math.min(a, b), x0, width, d);
  const t2 = pxToTime(Math.max(a, b), x0, width, d);
  return { fromMs: Math.round(t1), toMs: Math.round(t2) };
}

/** Clamps a range into the domain and keeps `from < to`; a range outside the domain gives null. */
export function clampRange(r: TimeRange, d: Domain): TimeRange | null {
  const fromMs = Math.max(d.from, Math.min(r.fromMs, r.toMs));
  const toMs = Math.min(d.to, Math.max(r.fromMs, r.toMs));
  return toMs > fromMs ? { fromMs, toMs } : null;
}

/** Moves a range by `deltaMs`, keeping its length and staying inside the domain. */
export function moveRange(r: TimeRange, deltaMs: number, d: Domain): TimeRange {
  const len = r.toMs - r.fromMs;
  const fromMs = Math.min(Math.max(d.from, r.fromMs + deltaMs), Math.max(d.from, d.to - len));
  return { fromMs, toMs: fromMs + len };
}

/** Zoom around the centre by `factor` (< 1 zooms in); never narrower than `minMs`. */
export function zoomRange(r: TimeRange, factor: number, d: Domain, minMs = 100): TimeRange {
  const mid = (r.fromMs + r.toMs) / 2;
  const half = Math.max(minMs, (r.toMs - r.fromMs) * factor) / 2;
  return clampRange({ fromMs: mid - half, toMs: mid + half }, d) ?? r;
}

export const sameRange = (a: TimeRange | null, b: TimeRange | null): boolean => (a === null || b === null ? a === b : a.fromMs === b.fromMs && a.toMs === b.toMs);

// ---------- text ----------

/** `ms` below 1 s, seconds with one decimal above (UX_SPEC ▸ numbers). */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return '—';
  if (Math.abs(ms) < 1000) return `${ms < 10 && ms % 1 !== 0 ? ms.toFixed(1) : Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/** mm:ss for elapsed clocks. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Bytes → "12.3 MB" (MB with one decimal; GB above 1024 MB). */
export function formatMB(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb < 0.05 && bytes > 0) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

/** Percentages: no decimals from 10 % up, one below. */
export const formatPercent = (p: number): string => (Number.isFinite(p) ? `${p >= 10 ? Math.round(p) : (Math.round(p * 10) / 10).toFixed(1)} %` : '—');

/** Compact count: 1 234 → "1.2 k". */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)} M`;
  if (Math.abs(n) >= 1e4) return `${Math.round(n / 1e3)} k`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(1)} k`;
  return String(Math.round(n * 10) / 10);
}

/** Unit-aware value text of a series (`unit` comes from the host: "%", "bytes", "bytes/s", "count/s", …). */
export function formatByUnit(v: number, unit: string): string {
  if (!Number.isFinite(v)) return '—';
  switch (unit) {
    case '%': return formatPercent(v);
    case 'bytes': return formatMB(v);
    case 'bytes/s': return `${formatMB(v)}/s`;
    case 'count/s': return `${formatCount(v)}/s`;
    case 'ms': return formatMs(v);
    default: return `${formatCount(v)}${unit ? ` ${unit}` : ''}`;
  }
}
