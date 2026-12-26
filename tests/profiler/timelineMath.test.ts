import { describe, expect, it } from 'vitest';
import type { MarkerRow } from '@/features/profiler/host/protocol';
import { applyDrag, bucketIndex, hitMarker, isFullDomain, layoutLanes, MARKER_VIEW, nearestTime, stepMarker, wheelZoom, zoneAt } from '@/features/profiler/timeline/timelineMath';

const D = { from: 0, to: 10_000 };
const mk = (kind: MarkerRow['kind'], startMs: number, durationMs = 0): MarkerRow => ({ kind, startMs, durationMs, count: 1, label: `${kind}@${startMs}` });

describe('timeline lanes and buckets', () => {
  it('lanes fill the height without overlap', () => {
    const lanes = layoutLanes(160, 3);
    expect(lanes.map((l) => l.id)).toEqual(['cpu', 'mem', 'alloc', 'events']);
    expect(lanes[0]!.top).toBe(0);
    for (let i = 1; i < lanes.length; i++) expect(lanes[i]!.top).toBe(lanes[i - 1]!.top + lanes[i - 1]!.height + 3);
    const last = lanes[3]!;
    expect(last.top + last.height).toBe(160);
  });
  it('maps times to buckets and rejects outside values', () => {
    expect(bucketIndex(0, 0, 1000, 10)).toBe(0);
    expect(bucketIndex(999, 0, 1000, 10)).toBe(9);
    expect(bucketIndex(1000, 0, 1000, 10)).toBe(9);
    expect(bucketIndex(-1, 0, 1000, 10)).toBe(-1);
    expect(bucketIndex(1001, 0, 1000, 10)).toBe(-1);
    expect(bucketIndex(5, 10, 10, 10)).toBe(-1);
  });
  it('finds the nearest time in a sorted array', () => {
    const t = [0, 100, 200, 400];
    expect(nearestTime(t, -5)).toBe(0);
    expect(nearestTime(t, 140)).toBe(1);
    expect(nearestTime(t, 310)).toBe(3);
    expect(nearestTime([], 1)).toBe(-1);
  });
});

describe('brush zones and drags', () => {
  const brush = { fromMs: 2000, toMs: 4000 };
  // 1000 px wide plot at x0 = 0 → 10 ms per px
  it('picks edge, body or new', () => {
    expect(zoneAt(200, brush, 0, 1000, D)).toBe('left');
    expect(zoneAt(400, brush, 0, 1000, D)).toBe('right');
    expect(zoneAt(300, brush, 0, 1000, D)).toBe('move');
    expect(zoneAt(700, brush, 0, 1000, D)).toBe('new');
    expect(zoneAt(300, null, 0, 1000, D)).toBe('new');
  });
  it('creates, moves and resizes while staying inside the domain', () => {
    expect(applyDrag('new', null, 1000, 3000, D)).toEqual({ fromMs: 1000, toMs: 3000 });
    expect(applyDrag('new', null, 3000, 1000, D)).toEqual({ fromMs: 1000, toMs: 3000 });
    expect(applyDrag('new', null, 1000, 1010, D, 50)).toBeNull();
    expect(applyDrag('move', brush, 3000, 4000, D)).toEqual({ fromMs: 3000, toMs: 5000 });
    expect(applyDrag('move', brush, 3000, 20_000, D)).toEqual({ fromMs: 8000, toMs: 10_000 });
    expect(applyDrag('left', brush, 2000, 1000, D)).toEqual({ fromMs: 1000, toMs: 4000 });
    expect(applyDrag('left', brush, 2000, 9000, D, 50)).toEqual({ fromMs: 3950, toMs: 4000 });
    expect(applyDrag('right', brush, 4000, 6000, D)).toEqual({ fromMs: 2000, toMs: 6000 });
    expect(applyDrag('right', brush, 4000, 0, D, 50)).toEqual({ fromMs: 2000, toMs: 2050 });
  });
});

describe('wheel zoom', () => {
  it('zooms in around the pointer and never leaves the domain', () => {
    const z = wheelZoom(D, 5000, -1, D);
    expect(z.to - z.from).toBeCloseTo(8000);
    expect(z.from).toBeCloseTo(1000);
    const edge = wheelZoom(D, 0, -1, D);
    expect(edge.from).toBe(0);
    const out = wheelZoom({ from: 4000, to: 6000 }, 5000, 1, D);
    expect(out.to - out.from).toBeCloseTo(2500);
  });
  it('stops at the minimum span and at the full range', () => {
    let v = D;
    for (let i = 0; i < 60; i++) v = wheelZoom(v, 5000, -1, D, 200);
    expect(v.to - v.from).toBeCloseTo(200);
    let w = { from: 4000, to: 4200 };
    for (let i = 0; i < 60; i++) w = wheelZoom(w, 4100, 1, D);
    expect(isFullDomain(w, D)).toBe(true);
  });
});

describe('markers', () => {
  const markers = [mk('gc', 1000, 20), mk('exception', 1005), mk('freeze', 3000, 500), mk('snapshot', 8000)];
  it('hits the marker under the pointer, spans count as distance 0', () => {
    expect(hitMarker(markers, 100.5, 0, 1000, D, 3)?.kind).toBe('exception');
    expect(hitMarker(markers, 320, 0, 1000, D, 3)?.kind).toBe('freeze');
    expect(hitMarker(markers, 600, 0, 1000, D, 3)).toBeNull();
    expect(hitMarker([], 5, 0, 1000, D)).toBeNull();
  });
  it('steps through markers in time order in both directions', () => {
    expect(stepMarker(markers, null, 1)?.startMs).toBe(1000);
    expect(stepMarker(markers, null, -1)?.startMs).toBe(8000);
    expect(stepMarker(markers, 1000, 1)?.kind).toBe('exception');
    expect(stepMarker(markers, 8000, 1)).toBeNull();
    expect(stepMarker(markers, 3000, -1)?.startMs).toBe(1005);
    expect(stepMarker(markers, 1000, -1)).toBeNull();
  });
  it('knows which page opens for each marker', () => {
    expect(MARKER_VIEW.gc).toBe('gc');
    expect(MARKER_VIEW.freeze).toBe('freezes');
    expect(MARKER_VIEW.snapshot).toBe('memory');
    expect(MARKER_VIEW.exception).toBe('events');
    expect(MARKER_VIEW.bookmark).toBeNull();
  });
});
