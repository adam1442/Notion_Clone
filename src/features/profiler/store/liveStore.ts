import { create } from 'zustand';
import { SeriesRing } from '@/features/performance/ring';
import type { ProfilerHostClient } from '../host/client';
import type { LiveSample } from '../host/protocol';

/** Series order in the ring. */
export const LIVE_SERIES = ['cpu', 'workingSet', 'gcHeap', 'alloc', 'gen0', 'gen1', 'gen2', 'exceptions', 'threads', 'queue', 'locks', 'gcTime'] as const;
export type LiveSeriesId = (typeof LIVE_SERIES)[number];
export const liveIndex = (id: LiveSeriesId): number => LIVE_SERIES.indexOf(id);

/** 5 minutes at the fastest rate (1 s) plus head-room. Typed arrays, never reallocated. */
export const LIVE_CAPACITY = 360;
export const liveRing = new SeriesRing(LIVE_CAPACITY, LIVE_SERIES.length);

export type LiveStatus = 'off' | 'connecting' | 'on' | 'ended' | 'error';

export interface LiveStore {
  status: LiveStatus;
  pid: number | null;
  latest: LiveSample | null;
  /** Bumped once per batch: charts redraw when it changes. */
  version: number;
  paused: boolean;
  dropped: number;
  marks: { tMs: number; label: string }[];
  message: string | null;
}

export const useLive = create<LiveStore>(() => ({ status: 'off', pid: null, latest: null, version: 0, paused: false, dropped: 0, marks: [], message: null }));

const nan = (v: number | null): number => (v === null ? NaN : v);
export const sampleValues = (s: LiveSample): number[] => [nan(s.cpuPercent), nan(s.workingSetBytes), nan(s.gcHeapBytes), nan(s.allocBytesPerSec), nan(s.gen0), nan(s.gen1), nan(s.gen2), nan(s.exceptionsPerSec), nan(s.threadCount), nan(s.threadPoolQueue), nan(s.lockContentionsPerSec), nan(s.timeInGcPercent)];

type Scheduler = (cb: () => void) => void;
const defaultScheduler: Scheduler = (cb) => (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && document.visibilityState === 'visible' ? void requestAnimationFrame(() => cb()) : void setTimeout(cb, 100));

/**
 * One live subscription at a time. Samples are collected and written to the ring once per frame (never while parsing),
 * so the UI thread is never blocked by a burst. `detach` sends `live.unsubscribe`: a hidden page costs the host nothing.
 */
export class LiveFeed {
  private subscriptionId: string | null = null;
  private off: (() => void)[] = [];
  private pending: LiveSample[] = [];
  private scheduled = false;
  private generation = 0;
  private tail = 0;

  constructor(private readonly schedule: Scheduler = defaultScheduler) {}

  get active(): boolean { return this.subscriptionId !== null; }

  async attach(client: Pick<ProfilerHostClient, 'request' | 'on'>, pid: number, intervalMs: number): Promise<void> {
    // Synchronous teardown first: a `detach` that arrives while the subscribe request is in flight must win.
    const previous = this.teardown();
    const gen = this.generation;
    if (previous) void client.request('live.unsubscribe', { subscriptionId: previous }).catch(() => undefined);
    this.tail = 0;
    liveRing.clear();
    useLive.setState({ status: 'connecting', pid, latest: null, message: null, version: useLive.getState().version + 1 });
    this.off.push(
      client.on('live.sample', (d) => { const s = d as LiveSample; if (s.subscriptionId === this.subscriptionId || this.subscriptionId === null) this.enqueue(s); }),
      client.on('live.ended', (d) => {
        const e = d as { subscriptionId: string; reason: { message: string } | null };
        if (e.subscriptionId === this.subscriptionId) { this.subscriptionId = null; useLive.setState({ status: 'ended', message: e.reason?.message ?? null }); }
      }),
    );
    try {
      const r = await client.request('live.subscribe', { pid, intervalMs });
      if (gen !== this.generation) { void client.request('live.unsubscribe', { subscriptionId: r.subscriptionId }).catch(() => undefined); return; }
      this.subscriptionId = r.subscriptionId;
      useLive.setState({ status: 'on' });
    } catch (e) {
      if (gen !== this.generation) return;
      this.dropListeners();
      useLive.setState({ status: 'error', message: (e as Error).message });
    }
  }

  async detach(client: Pick<ProfilerHostClient, 'request'>): Promise<void> {
    const id = this.teardown();
    if (useLive.getState().status !== 'off') useLive.setState({ status: 'off' });
    if (id) { try { await client.request('live.unsubscribe', { subscriptionId: id }); } catch { /* host already gone */ } }
  }

  /** Invalidates every in-flight attach, drops listeners and pending samples; returns the subscription to close. */
  private teardown(): string | null {
    this.generation++;
    this.dropListeners();
    this.pending = [];
    const id = this.subscriptionId;
    this.subscriptionId = null;
    return id;
  }

  private dropListeners(): void { this.off.forEach((f) => f()); this.off = []; }

  private enqueue(s: LiveSample): void {
    if (useLive.getState().paused) return;
    this.pending.push(s);
    if (this.scheduled) return;
    this.scheduled = true;
    this.schedule(() => this.flush());
  }

  /** Exposed for tests. */
  flush(): void {
    this.scheduled = false;
    const batch = this.pending;
    this.pending = [];
    if (batch.length === 0) return;
    for (const s of batch) liveRing.push(s.tMs, sampleValues(s));
    const dropped = batch.reduce((m, s) => Math.max(m, s.droppedSamples), 0);
    const last = batch[batch.length - 1]!;
    this.tail = last.tMs;
    useLive.setState((st) => ({ latest: last, version: st.version + 1, dropped: Math.max(st.dropped, dropped) }));
  }

  setPaused(p: boolean): void { useLive.setState({ paused: p }); if (!p) this.pending = []; }

  clear(): void {
    liveRing.clear();
    this.pending = [];
    useLive.setState((s) => ({ latest: null, marks: [], dropped: 0, version: s.version + 1 }));
  }

  mark(label: string): number { const tMs = this.tail; useLive.setState((s) => ({ marks: [...s.marks, { tMs, label }].slice(-50), version: s.version + 1 })); return tMs; }
}

export const liveFeed = new LiveFeed();
