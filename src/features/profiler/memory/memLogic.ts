/** Pure logic of the Memory and GC pages: formatting, type rows, headlines, histogram, status thresholds. No React. */
import type { GcEvent, GcInfo, HeapDiffRow, HeapDominatorRow, HeapTypeRow, LevelSeries, PauseBucket } from '../host/protocol';
import { diffHeadline, formatBytes } from '../insights/heapHeadlines';
import { ArraySource } from '../ui/kit/chartMath';

export { diffHeadline, formatBytes };

/** 12 345 (a thin space separates thousands, independent of the OS locale). */
export const spaced = (n: number): string => (n < 0 ? '−' : '') + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** `+1 200` / `−5` / `±0`. */
export const signedCount = (n: number): string => (n === 0 ? '±0' : `${n > 0 ? '+' : '−'}${spaced(Math.abs(n))}`);
export const signedBytes = (n: number): string => (n === 0 ? '±0 B' : `${n > 0 ? '+' : '−'}${formatBytes(Math.abs(n))}`);

/** Splits `System.Collections.Generic.List`1[[X, Y]]` into namespace and short name without tearing generics apart. */
export function splitType(full: string): { namespace: string; name: string } {
  const cleaned = full.replace(/, [A-Za-z0-9_.]+, Version=[^\]]*/g, '').replace(/\[\[(.*?)\]\]/g, '<$1>');
  const stop = cleaned.search(/[<[`]/);
  const head = stop === -1 ? cleaned : cleaned.slice(0, stop);
  const dot = head.lastIndexOf('.');
  if (dot === -1) return { namespace: '', name: cleaned };
  return { namespace: cleaned.slice(0, dot), name: cleaned.slice(dot + 1) };
}

export const GEN_NAMES = ['Gen 0', 'Gen 1', 'Gen 2', 'LOH', 'POH'] as const;

/** Share of each generation (gen0, gen1, gen2, LOH, POH) among the objects of a type. Sums to 1 (or all 0 for no objects). */
export function genMix(generations: readonly number[]): number[] {
  const five = GEN_NAMES.map((_, i) => Math.max(0, generations[i] ?? 0));
  const sum = five.reduce((a, b) => a + b, 0);
  return five.map((v) => (sum > 0 ? v / sum : 0));
}

export interface TypeRowModel { key: number; name: string; namespace: string; count: string; bytes: string; percent: string; mix: number[]; mixText: string; isUser: boolean; full: string }

export function typeRowModel(r: HeapTypeRow): TypeRowModel {
  const { namespace, name } = splitType(r.type);
  const mix = genMix(r.generations);
  const mixText = mix.map((f, i) => (f > 0 ? `${GEN_NAMES[i]} ${Math.round(f * 100)} %` : '')).filter(Boolean).join(', ');
  return {
    key: r.typeId, name, namespace, count: spaced(r.count), bytes: formatBytes(r.bytes),
    percent: r.percent < 0.1 && r.percent > 0 ? '< 0.1 %' : `${(Math.round(r.percent * 10) / 10).toFixed(1)} %`, mix, mixText, isUser: r.isUserType, full: r.type,
  };
}

export interface DiffRowModel { key: string; name: string; namespace: string; countA: string; countB: string; deltaCount: string; deltaBytes: string; tone: 'up' | 'down' | 'same'; headline: string; isUser: boolean; full: string }

export function diffRowModel(r: HeapDiffRow): DiffRowModel {
  const { namespace, name } = splitType(r.type);
  return {
    key: `${r.module}|${r.type}`, name, namespace, countA: spaced(r.countA), countB: spaced(r.countB), deltaCount: signedCount(r.deltaCount), deltaBytes: signedBytes(r.deltaBytes),
    tone: r.deltaBytes > 0 || r.deltaCount > 0 ? 'up' : r.deltaBytes < 0 || r.deltaCount < 0 ? 'down' : 'same', headline: diffHeadline(r), isUser: r.isUserType, full: r.type,
  };
}

/** The single most important sentence of a comparison: your own growing type first, else the biggest growth; null = nothing grew. */
export function topDiffHeadline(rows: readonly HeapDiffRow[]): string | null {
  const growing = rows.filter((r) => r.deltaBytes > 0 || r.deltaCount > 0);
  if (growing.length === 0) return null;
  const best = [...growing].sort((a, b) => Number(b.isUserType) - Number(a.isUserType) || b.deltaBytes - a.deltaBytes)[0]!;
  return diffHeadline(best);
}

export type QuickFilter = 'none' | 'grew' | 'largest' | 'finalizer';
/** Only these exist on the host today (there is no per-type finalizer flag in the snapshot index). */
export const QUICK_AVAILABLE: Record<QuickFilter, boolean> = { none: true, grew: true, largest: true, finalizer: false };

/** One bar of the "top retainers" summary: the share of the heap each row keeps alive. */
export interface Slice { label: string; fraction: number; bytes: number }
export function sliceBar(rows: readonly Pick<HeapDominatorRow, 'label' | 'retainedBytes'>[], total: number, max = 8): Slice[] {
  if (!(total > 0)) return [];
  const top = [...rows].sort((a, b) => b.retainedBytes - a.retainedBytes).slice(0, max);
  const used = top.reduce((a, r) => a + r.retainedBytes, 0);
  const slices = top.filter((r) => r.retainedBytes > 0).map((r) => ({ label: r.label, bytes: r.retainedBytes, fraction: Math.min(1, r.retainedBytes / total) }));
  const rest = Math.max(0, total - used);
  if (rest > 0) slices.push({ label: 'Everything else', bytes: rest, fraction: rest / total });
  return slices;
}

// ---------------- GC ----------------

export type Tone = 'ok' | 'warn' | 'bad';
export const TONE_WORD: Record<Tone, string> = { ok: 'Healthy', warn: 'Watch', bad: 'Problem' };
const worse = (a: Tone, b: Tone): Tone => (a === 'bad' || b === 'bad' ? 'bad' : a === 'warn' || b === 'warn' ? 'warn' : 'ok');

/** Starting values from INSIGHTS.md (not yet calibrated). `ok` up to the first number, `warn` up to the second, else `bad`. */
export const GC_THRESHOLDS = {
  timeInGcPercent: [3, 10], longestPauseMs: [50, 100], gen2PerTenSeconds: [0.3, 1], inducedCollections: [0, 2], fragmentationPercent: [20, 40],
} as const;

export function toneOf(value: number, [okMax, warnMax]: readonly [number, number]): Tone {
  return value <= okMax ? 'ok' : value <= warnMax ? 'warn' : 'bad';
}

export interface GcChip { id: 'share' | 'pause' | 'gen2' | 'induced' | 'fragmentation'; label: string; value: string; tone: Tone; hint: string }

/** Status chips of the GC page. `durationMs` is the recording length (0 = unknown → the Gen 2 rate is left out). */
export function gcChips(info: GcInfo, durationMs: number, fragmentationPercent: number | null = null): { chips: GcChip[]; overall: Tone } {
  const T = GC_THRESHOLDS;
  const chips: GcChip[] = [
    { id: 'share', label: 'Time in GC', value: `${info.timeInGcPercent.toFixed(1)} %`, tone: toneOf(info.timeInGcPercent, T.timeInGcPercent), hint: 'Share of the recording the app was stopped for garbage collection (measured).' },
    { id: 'pause', label: 'Longest pause', value: `${Math.round(info.maxPauseMs * 10) / 10} ms`, tone: toneOf(info.maxPauseMs, T.longestPauseMs), hint: 'The longest time one collection stopped your app (measured).' },
  ];
  if (durationMs > 0) {
    const rate = info.gen2 / (durationMs / 10_000);
    chips.push({ id: 'gen2', label: 'Full collections', value: `${info.gen2} (${(Math.round(rate * 10) / 10).toFixed(1)} per 10 s)`, tone: toneOf(rate, T.gen2PerTenSeconds), hint: 'Gen 2 collections look at the whole heap and are the slowest. More than 1 per 10 s is a problem.' });
  }
  chips.push({ id: 'induced', label: 'Forced by code', value: String(info.induced), tone: toneOf(info.induced, T.inducedCollections), hint: 'Collections requested with GC.Collect(). Usually not needed.' });
  if (fragmentationPercent !== null) chips.push({ id: 'fragmentation', label: 'Fragmentation', value: `${Math.round(fragmentationPercent)} %`, tone: toneOf(fragmentationPercent, T.fragmentationPercent), hint: 'Free gaps inside the heap after the last collection (measured by the runtime; thresholds are starting values).' });
  return { chips, overall: chips.reduce<Tone>((t, c) => worse(t, c.tone), 'ok') };
}

/** Fragmentation of the last GC that reported it: free bytes ÷ heap size after it. */
export function lastFragmentationPercent(events: readonly GcEvent[]): number | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.fragmentation && e.sizeAfter) {
      const size = e.sizeAfter.reduce((a, b) => a + b, 0);
      const frag = e.fragmentation.reduce((a, b) => a + b, 0);
      return size > 0 ? Math.min(100, (frag / size) * 100) : null;
    }
  }
  return null;
}

export interface HistBar { label: string; count: number; fraction: number }
const bucketLabel = (b: PauseBucket): string => (b.toMs === null ? `≥ ${b.fromMs} ms` : b.fromMs === 0 ? `< ${b.toMs} ms` : `${b.fromMs}–${b.toMs} ms`);

/** The host's pause histogram as bars; `fraction` is relative to the tallest bar. */
export function histogramBars(buckets: readonly PauseBucket[]): HistBar[] {
  const max = buckets.reduce((a, b) => Math.max(a, b.count), 0);
  return buckets.map((b) => ({ label: bucketLabel(b), count: b.count, fraction: max > 0 ? b.count / max : 0 }));
}

/** Bins raw pauses into the given upper edges (ms); the last bin is open-ended. Used when a filter is active. */
export function binPauses(pauses: readonly number[], edges: readonly number[] = [1, 5, 10, 50, 100, 250]): PauseBucket[] {
  const out: PauseBucket[] = [];
  let from = 0;
  for (const e of edges) { out.push({ fromMs: from, toMs: e, count: 0 }); from = e; }
  out.push({ fromMs: from, toMs: null, count: 0 });
  for (const p of pauses) {
    const i = edges.findIndex((e) => p < e);
    out[i === -1 ? out.length - 1 : i]!.count++;
  }
  return out;
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;
}

/** Cumulative values for a stacked area; the raw series stay available for the read-out. `null` points count as 0 unless every layer is null. */
export function stackSeries(layers: readonly LevelSeries[]): { stacked: ArraySource; raw: ArraySource; times: number[] } {
  const first = layers[0];
  if (!first) return { stacked: new ArraySource([], []), raw: new ArraySource([], []), times: [] };
  const n = first.t.length;
  const cumulative: (number | null)[][] = layers.map(() => new Array<number | null>(n).fill(null));
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let any = false;
    layers.forEach((l, li) => {
      const v = l.v[i];
      if (v !== null && v !== undefined) { sum += v; any = true; }
      cumulative[li]![i] = any ? sum : null;
    });
  }
  return { stacked: new ArraySource(first.t, cumulative), raw: new ArraySource(first.t, layers.map((l) => l.v)), times: first.t };
}

/** A GC pause in the same words everywhere. */
export const gcKindLabel = (e: Pick<GcEvent, 'type' | 'generation'>): string => `Gen ${e.generation} · ${e.type === 'background' ? 'background' : e.type === 'foreground' ? 'foreground' : 'blocking'}`;
