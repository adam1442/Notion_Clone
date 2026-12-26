import type { FlameRow } from '../host/protocol';

/**
 * Pure layout of the flame graph (no DOM, no canvas): an interval index over the rows the host sent, the visible rectangles for a
 * zoom window, min-width culling, hit-testing in O(log n) and keyboard neighbours. Rows are identified by their INDEX in the host's
 * array (merged "N small frames" boxes all have id 0).
 */

const EPS = 1e-9;

export interface FlameIndex {
  rows: readonly FlameRow[];
  maxDepth: number;
  /** Row indices per depth, sorted by `startFraction`. Boxes of one depth never overlap. */
  byDepth: Int32Array[];
  /** Index of the row one level up that contains this row, or -1. */
  parent: Int32Array;
  /** Widest real (non-merged) child, or -1. */
  heaviestChild: Int32Array;
}

export interface FlameView { start: number; width: number }
export const FULL_VIEW: FlameView = { start: 0, width: 1 };

export interface FlameRect { index: number; x: number; y: number; w: number; h: number }

export interface LayoutOptions {
  pxWidth: number;
  pxHeight: number;
  rowHeight: number;
  /** Icicle: the root is at the top. Otherwise (flame) the root is at the bottom. */
  inverted: boolean;
  /** Boxes narrower than this are not drawn (default 1 px). */
  minPx?: number;
}

export function buildIndex(rows: readonly FlameRow[]): FlameIndex {
  let maxDepth = -1;
  for (const r of rows) if (r.depth > maxDepth) maxDepth = r.depth;
  const buckets: number[][] = Array.from({ length: maxDepth + 1 }, () => []);
  rows.forEach((r, i) => buckets[r.depth]!.push(i));
  const byDepth = buckets.map((b) => Int32Array.from(b.sort((a, c) => rows[a]!.startFraction - rows[c]!.startFraction || rows[c]!.widthFraction - rows[a]!.widthFraction)));
  const parent = new Int32Array(rows.length).fill(-1);
  const heaviestChild = new Int32Array(rows.length).fill(-1);
  for (let d = 1; d <= maxDepth; d++) {
    const up = byDepth[d - 1]!;
    for (const i of byDepth[d]!) {
      const r = rows[i]!;
      const p = lastStartAtMost(rows, up, r.startFraction + EPS);
      if (p < 0) continue;
      const pr = rows[up[p]!]!;
      if (pr.startFraction + pr.widthFraction + EPS < r.startFraction + r.widthFraction) continue;
      parent[i] = up[p]!;
      const best = heaviestChild[up[p]!]!;
      if (r.methodId !== null && (best < 0 || r.widthFraction > rows[best]!.widthFraction)) heaviestChild[up[p]!] = i;
    }
  }
  return { rows, maxDepth, byDepth, parent, heaviestChild };
}

/** Position (in `arr`) of the last row whose start is ≤ `value`, or -1. */
function lastStartAtMost(rows: readonly FlameRow[], arr: Int32Array, value: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[arr[mid]!]!.startFraction <= value) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** Position of the first row whose END is after `value` (boxes of one depth do not overlap, so ends are increasing). */
function firstEndAfter(rows: readonly FlameRow[], arr: Int32Array, value: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const r = rows[arr[mid]!]!;
    if (r.startFraction + r.widthFraction > value) hi = mid; else lo = mid + 1;
  }
  return lo;
}

export const rowY = (depth: number, o: Pick<LayoutOptions, 'inverted' | 'pxHeight' | 'rowHeight'>): number =>
  o.inverted ? depth * o.rowHeight : o.pxHeight - (depth + 1) * o.rowHeight;

export const contentHeight = (index: FlameIndex, rowHeight: number): number => Math.max(1, index.maxDepth + 1) * rowHeight;

/** Rectangles to draw for `view`. Boxes narrower than `minPx` are culled, and so are all their (even narrower) descendants. */
export function layout(index: FlameIndex, view: FlameView, o: LayoutOptions): FlameRect[] {
  const out: FlameRect[] = [];
  const minPx = o.minPx ?? 1;
  const scale = o.pxWidth / view.width;
  const end = view.start + view.width;
  for (let d = 0; d <= index.maxDepth; d++) {
    const arr = index.byDepth[d]!;
    const y = rowY(d, o);
    if (y + o.rowHeight < 0 || y > o.pxHeight) continue;
    for (let k = firstEndAfter(index.rows, arr, view.start + EPS); k < arr.length; k++) {
      const r = index.rows[arr[k]!]!;
      if (r.startFraction >= end - EPS) break;
      const w = r.widthFraction * scale;
      if (w < minPx) continue;
      const x = (r.startFraction - view.start) * scale;
      const x0 = Math.max(0, x);
      const x1 = Math.min(o.pxWidth, x + w);
      if (x1 - x0 < minPx) continue;
      out.push({ index: arr[k]!, x: x0, y, w: x1 - x0, h: o.rowHeight });
    }
  }
  return out;
}

/** Index of the row under (x, y), or -1. No scan: one binary search in one depth. */
export function hitTest(index: FlameIndex, view: FlameView, o: LayoutOptions, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= o.pxWidth || y >= o.pxHeight) return -1;
  const depth = Math.floor(o.inverted ? y / o.rowHeight : (o.pxHeight - y) / o.rowHeight);
  if (depth < 0 || depth > index.maxDepth) return -1;
  const arr = index.byDepth[depth]!;
  const f = view.start + (x / o.pxWidth) * view.width;
  const p = lastStartAtMost(index.rows, arr, f);
  if (p < 0) return -1;
  const r = index.rows[arr[p]!]!;
  if (f > r.startFraction + r.widthFraction) return -1;
  return r.widthFraction / view.width * o.pxWidth < (o.minPx ?? 1) ? -1 : arr[p]!;
}

/** The window that shows exactly row `i` (clamped to at least 0.1 % of the recording so a thin box stays usable). */
export function zoomView(index: FlameIndex, i: number): FlameView {
  const r = index.rows[i];
  if (!r) return FULL_VIEW;
  const width = Math.max(r.widthFraction, 0.001);
  return { start: Math.min(r.startFraction, 1 - width), width };
}

export const sameView = (a: FlameView, b: FlameView): boolean => Math.abs(a.start - b.start) < 1e-12 && Math.abs(a.width - b.width) < 1e-12;

/** Animation step: interpolates the window in log-width space so zooming feels even. `t` in [0, 1]. */
export function lerpView(a: FlameView, b: FlameView, t: number): FlameView {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const width = Math.exp(Math.log(a.width) + (Math.log(b.width) - Math.log(a.width)) * e);
  return { start: a.start + (b.start - a.start) * e, width };
}

/** Search: which rows contain `query` (case-insensitive). Merged boxes never match. */
export function findMatches(index: FlameIndex, query: string): { flags: Uint8Array; count: number } {
  const flags = new Uint8Array(index.rows.length);
  const q = query.trim().toLowerCase();
  if (!q) return { flags, count: 0 };
  let count = 0;
  index.rows.forEach((r, i) => { if (r.methodId !== null && r.name.toLowerCase().includes(q)) { flags[i] = 1; count++; } });
  return { flags, count };
}

export type Neighbour = 'parent' | 'child' | 'prev' | 'next';

/** Keyboard navigation between frames: up/down the stack, left/right among the boxes of the same depth. */
export function neighbour(index: FlameIndex, i: number, dir: Neighbour): number {
  if (dir === 'parent') return index.parent[i]!;
  if (dir === 'child') return index.heaviestChild[i]!;
  const row = index.rows[i];
  if (!row) return -1;
  const arr = index.byDepth[row.depth]!;
  const at = arr.indexOf(i);
  const step = dir === 'next' ? 1 : -1;
  for (let k = at + step; k >= 0 && k < arr.length; k += step) if (index.rows[arr[k]!]!.methodId !== null) return arr[k]!;
  return -1;
}

/** Row indices from the root down to `i`. */
export function pathTo(index: FlameIndex, i: number): number[] {
  const path: number[] = [];
  for (let k = i; k >= 0; k = index.parent[k]!) path.push(k);
  return path.reverse();
}

/** Sum of the widths of all boxes of one depth (for tests: never exceeds 1). */
export function depthCoverage(index: FlameIndex, depth: number): number {
  let sum = 0;
  for (const i of index.byDepth[depth] ?? []) sum += index.rows[i]!.widthFraction;
  return sum;
}

/** Caches `measureText` per (font, text) and fits a label into a width with an ellipsis (binary search over the length). */
export class TextFitter {
  private readonly cache = new Map<string, number>();
  constructor(private readonly measure: (text: string) => number, private readonly limit = 6000) {}
  width(text: string): number {
    const hit = this.cache.get(text);
    if (hit !== undefined) return hit;
    const w = this.measure(text);
    if (this.cache.size >= this.limit) this.cache.clear();
    this.cache.set(text, w);
    return w;
  }
  get size(): number { return this.cache.size; }
  fit(text: string, maxWidth: number): string {
    if (maxWidth <= 0) return '';
    if (this.width(text) <= maxWidth) return text;
    const ell = '…';
    if (this.width(ell) > maxWidth) return '';
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.width(text.slice(0, mid) + ell) <= maxWidth) lo = mid; else hi = mid - 1;
    }
    return lo === 0 ? ell : text.slice(0, lo) + ell;
  }
}
