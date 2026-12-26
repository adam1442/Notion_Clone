/**
 * Pure maths of the master timeline (no DOM): lane layout, brush zones and drags, wheel zoom, marker hit-testing and
 * stepping, value look-up for the hover read-out. Unit-tested in tests/profiler/timelineMath.test.ts.
 */
import type { MarkerRow, TimeRange } from '../host/protocol';
import { clampRange, moveRange, timeToPx, pxToTime, type Domain } from '../ui/kit/chartMath';
import type { ViewId } from '../store/uiStore';

export type LaneId = 'cpu' | 'mem' | 'alloc' | 'events';
export interface LaneRect { id: LaneId; top: number; height: number }

/** Relative heights of the lanes, top to bottom. */
export const LANE_WEIGHTS: readonly { id: LaneId; weight: number }[] = [
  { id: 'cpu', weight: 3 }, { id: 'mem', weight: 3 }, { id: 'alloc', weight: 2 }, { id: 'events', weight: 2 },
];

/** Splits `totalH` (without the time axis) between the lanes. Heights are whole pixels and sum to `totalH - gaps`. */
export function layoutLanes(totalH: number, gap = 3, weights = LANE_WEIGHTS): LaneRect[] {
  const usable = Math.max(0, totalH - gap * (weights.length - 1));
  const sum = weights.reduce((a, w) => a + w.weight, 0);
  const out: LaneRect[] = [];
  let top = 0;
  let used = 0;
  weights.forEach((w, i) => {
    const last = i === weights.length - 1;
    const h = last ? usable - used : Math.floor((usable * w.weight) / sum);
    out.push({ id: w.id, top, height: h });
    top += h + gap;
    used += h;
  });
  return out;
}

/** Bucket (0…n-1) a time falls into; -1 when outside `[from,to]`. */
export function bucketIndex(t: number, from: number, to: number, n: number): number {
  if (!(to > from) || n <= 0 || t < from || t > to) return -1;
  return Math.min(n - 1, Math.floor(((t - from) / (to - from)) * n));
}

export type Zone = 'new' | 'move' | 'left' | 'right';
export const EDGE_PX = 6;

/** What a pointer press at `px` would do with the current selection. */
export function zoneAt(px: number, brush: TimeRange | null, x0: number, width: number, d: Domain, edge = EDGE_PX): Zone {
  if (!brush) return 'new';
  const a = timeToPx(brush.fromMs, x0, width, d);
  const b = timeToPx(brush.toMs, x0, width, d);
  if (Math.abs(px - a) <= edge) return 'left';
  if (Math.abs(px - b) <= edge) return 'right';
  if (px > a && px < b) return 'move';
  return 'new';
}

/** The selection after dragging from `startT` to `nowT`. `null` = no selection (a click, or a drag that is too short). */
export function applyDrag(zone: Zone, start: TimeRange | null, startT: number, nowT: number, d: Domain, minMs = 50): TimeRange | null {
  if (zone === 'new' || !start) {
    const a = Math.min(startT, nowT);
    const b = Math.max(startT, nowT);
    return b - a < minMs ? null : clampRange({ fromMs: a, toMs: b }, d);
  }
  if (zone === 'move') return moveRange(start, nowT - startT, d);
  if (zone === 'left') return clampRange({ fromMs: Math.min(nowT, start.toMs - minMs), toMs: start.toMs }, d);
  return clampRange({ fromMs: start.fromMs, toMs: Math.max(nowT, start.fromMs + minMs) }, d);
}

/** Zooms the visible window around `anchorT` (wheel up = in). The result always lies inside `full`. */
export function wheelZoom(view: Domain, anchorT: number, deltaY: number, full: Domain, minMs = 200): Domain {
  const span = view.to - view.from;
  const fullSpan = full.to - full.from;
  const factor = deltaY < 0 ? 0.8 : 1.25;
  const next = Math.min(fullSpan, Math.max(Math.min(minMs, fullSpan), span * factor));
  const ratio = span > 0 ? Math.min(1, Math.max(0, (anchorT - view.from) / span)) : 0.5;
  let from = anchorT - ratio * next;
  from = Math.max(full.from, Math.min(from, full.to - next));
  return { from, to: from + next };
}

export const isFullDomain = (view: Domain, full: Domain): boolean => view.from <= full.from + 1e-6 && view.to >= full.to - 1e-6;

/** Visual width of a marker; spans shorter than this are drawn this wide. */
export const MARKER_MIN_PX = 2;

/** The marker under `px` (or within `tol` px), nearest first; a span counts as distance 0 inside it. */
export function hitMarker(markers: readonly MarkerRow[], px: number, x0: number, width: number, d: Domain, tol = 5): MarkerRow | null {
  let best: MarkerRow | null = null;
  let bestDist = Infinity;
  for (const m of markers) {
    const a = timeToPx(m.startMs, x0, width, d);
    const b = Math.max(a + MARKER_MIN_PX, timeToPx(m.startMs + m.durationMs, x0, width, d));
    const dist = px >= a && px <= b ? 0 : Math.min(Math.abs(px - a), Math.abs(px - b));
    if (dist <= tol && dist <= bestDist) { best = m; bestDist = dist; }
  }
  return best;
}

/** Next (`dir` = 1) or previous (-1) marker after `fromMs`; `null` when there is none. Markers need not be sorted. */
export function stepMarker(markers: readonly MarkerRow[], fromMs: number | null, dir: 1 | -1): MarkerRow | null {
  const sorted = [...markers].sort((a, b) => a.startMs - b.startMs);
  if (sorted.length === 0) return null;
  if (fromMs === null) return dir === 1 ? sorted[0]! : sorted[sorted.length - 1]!;
  if (dir === 1) return sorted.find((m) => m.startMs > fromMs) ?? null;
  for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i]!.startMs < fromMs) return sorted[i]!;
  return null;
}

/** Index of the point nearest to `t` in a sorted time array; -1 when empty. */
export function nearestTime(t: ArrayLike<number>, x: number): number {
  const n = t.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid]! < x) lo = mid + 1; else hi = mid;
  }
  if (lo > 0 && Math.abs(t[lo - 1]! - x) <= Math.abs(t[lo]! - x)) return lo - 1;
  return lo;
}

/** The view that shows a marker's event. `null` = nothing to open (bookmarks only select a time). */
export const MARKER_VIEW: Record<MarkerRow['kind'], ViewId | null> = {
  gc: 'gc', exception: 'events', contention: 'events', freeze: 'freezes', snapshot: 'memory', bookmark: null,
};

export const MARKER_NAME: Record<MarkerRow['kind'], string> = {
  gc: 'GC pause', exception: 'Exceptions', contention: 'Lock wait', freeze: 'UI freeze', snapshot: 'Snapshot', bookmark: 'Bookmark',
};

/** A time label for the axis. */
export const axisTicks = (d: Domain, count: number): number[] => Array.from({ length: count + 1 }, (_, i) => d.from + ((d.to - d.from) * i) / Math.max(1, count));

export { pxToTime, timeToPx };
