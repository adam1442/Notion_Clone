// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveSample } from '@/features/profiler/host/protocol';
import { LiveFeed, LIVE_CAPACITY, liveIndex, liveRing, sampleValues, useLive } from '@/features/profiler/store/liveStore';
import { useTimeRange } from '@/features/profiler/store/uiStore';

const sample = (tMs: number, over: Partial<LiveSample> = {}): LiveSample => ({ subscriptionId: 'sub', tMs, droppedSamples: 0, cpuPercent: 10, workingSetBytes: 1e8, gcHeapBytes: 5e7, allocBytesPerSec: null, gen0: 1, gen1: 0, gen2: 0, exceptionsPerSec: 0, threadCount: 8, threadPoolQueue: 0, lockContentionsPerSec: 0, timeInGcPercent: 1, ...over });

function host() {
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const calls: { type: string; params: unknown }[] = [];
  return {
    calls,
    emit: (e: string, d: unknown) => listeners.get(e)?.forEach((f) => f(d)),
    client: {
      on: (e: string, cb: (d: unknown) => void) => { let s = listeners.get(e); if (!s) listeners.set(e, (s = new Set())); s.add(cb); return () => void s!.delete(cb); },
      request: async (type: string, params: unknown) => { calls.push({ type, params }); return type === 'live.subscribe' ? { subscriptionId: 'sub' } : {}; },
    } as never,
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

beforeEach(() => { liveRing.clear(); useLive.setState({ status: 'off', pid: null, latest: null, version: 0, paused: false, dropped: 0, marks: [], message: null }); });

describe('LiveFeed', () => {
  it('subscribes once, batches a burst into one store update and writes the ring', async () => {
    const h = host();
    let run: (() => void) | null = null;
    const feed = new LiveFeed((cb) => { run = cb; });
    await feed.attach(h.client, 7, 1000);
    expect(h.calls[0]).toEqual({ type: 'live.subscribe', params: { pid: 7, intervalMs: 1000 } });
    let renders = 0;
    const off = useLive.subscribe(() => renders++);
    const before = renders;
    for (let i = 1; i <= 50; i++) h.emit('live.sample', sample(i * 1000));
    expect(liveRing.length).toBe(0);
    run!();
    expect(liveRing.length).toBe(50);
    expect(renders - before).toBe(1);
    expect(liveRing.valueAt(liveIndex('cpu'), 49)).toBe(10);
    expect(Number.isNaN(liveRing.valueAt(liveIndex('alloc'), 0))).toBe(true);
    off();
  });

  it('keeps at most the ring capacity (5 minutes) and never allocates more', async () => {
    const h = host();
    const feed = new LiveFeed((cb) => cb());
    await feed.attach(h.client, 1, 1000);
    for (let i = 0; i < LIVE_CAPACITY + 100; i++) h.emit('live.sample', sample(i * 1000));
    expect(liveRing.length).toBe(LIVE_CAPACITY);
    expect(liveRing.timeAt(0)).toBe(100 * 1000);
  });

  it('pause ignores samples; clear empties; marks are bookmarks on the last time', async () => {
    const h = host();
    const feed = new LiveFeed((cb) => cb());
    await feed.attach(h.client, 1, 1000);
    h.emit('live.sample', sample(1000));
    feed.setPaused(true);
    h.emit('live.sample', sample(2000));
    expect(liveRing.length).toBe(1);
    feed.setPaused(false);
    expect(feed.mark('here')).toBe(1000);
    expect(useLive.getState().marks).toEqual([{ tMs: 1000, label: 'here' }]);
    feed.clear();
    expect(liveRing.length).toBe(0);
    expect(useLive.getState().marks).toEqual([]);
  });

  it('detach unsubscribes and drops every listener: a hidden page costs the host nothing', async () => {
    const h = host();
    const feed = new LiveFeed((cb) => cb());
    await feed.attach(h.client, 1, 1000);
    expect(h.listenerCount()).toBeGreaterThan(0);
    await feed.detach(h.client);
    expect(h.calls.at(-1)).toEqual({ type: 'live.unsubscribe', params: { subscriptionId: 'sub' } });
    expect(h.listenerCount()).toBe(0);
    h.emit('live.sample', sample(5000));
    expect(liveRing.length).toBe(0);
    expect(useLive.getState().status).toBe('off');
  });

  it('a detach during subscribe does not leak a subscription', async () => {
    const h = host();
    const feed = new LiveFeed((cb) => cb());
    const p = feed.attach(h.client, 1, 1000);
    await feed.detach(h.client);
    await p;
    expect(h.calls.filter((c) => c.type === 'live.unsubscribe').length).toBeGreaterThanOrEqual(1);
    expect(feed.active).toBe(false);
  });

  it('reports the end of the stream and maps nulls to NaN, never to 0', async () => {
    const h = host();
    const feed = new LiveFeed((cb) => cb());
    await feed.attach(h.client, 1, 1000);
    h.emit('live.ended', { subscriptionId: 'sub', reason: { message: 'gone' } });
    expect(useLive.getState()).toMatchObject({ status: 'ended', message: 'gone' });
    expect(sampleValues(sample(0, { cpuPercent: null })).every((v, i) => (i === liveIndex('cpu') ? Number.isNaN(v) : true))).toBe(true);
  });
});

describe('selective subscriptions (re-render counts)', () => {
  it('a component that selects one field does not re-render when another field changes', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const renders = { cpu: 0, whole: 0 };
    const Cpu = () => { renders.cpu++; return createElement('span', null, useLive((s) => s.latest?.cpuPercent ?? 'none')); };
    const Whole = () => { renders.whole++; useLive(); return null; };
    const el = document.createElement('div');
    const root = createRoot(el);
    await act(async () => { root.render(createElement('div', null, createElement(Cpu), createElement(Whole))); });
    const c0 = renders.cpu; const w0 = renders.whole;
    await act(async () => { useLive.setState({ latest: sample(1, { cpuPercent: 5 }) }); });
    expect(renders.cpu - c0).toBe(1);
    await act(async () => { useLive.setState({ latest: sample(2, { cpuPercent: 5, workingSetBytes: 9e9 }) }); });
    await act(async () => { useLive.setState({ paused: true }); });
    expect(renders.cpu - c0).toBe(1); // unchanged value ⇒ no re-render
    expect(renders.whole - w0).toBe(3); // the anti-pattern re-renders on everything
    expect(el.textContent).toBe('5');
    act(() => root.unmount());
  });

  it('the shared time range store ignores equal ranges', () => {
    const fn = vi.fn();
    const off = useTimeRange.subscribe(fn);
    useTimeRange.getState().set({ fromMs: 1, toMs: 2 });
    useTimeRange.getState().set({ fromMs: 1, toMs: 2 });
    useTimeRange.getState().clear();
    useTimeRange.getState().clear();
    expect(fn).toHaveBeenCalledTimes(2);
    off();
  });
});
