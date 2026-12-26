/** Micro-benchmark of the per-frame math of the canvas charts (no canvas in Node, so drawing itself is not measured). */
import { describe, expect, it } from 'vitest';
import { buildIndex, FULL_VIEW, layout } from '@/features/profiler/cpu/flameLayout';
import type { FlameRow } from '@/features/profiler/host/protocol';
import { ArraySource, downsampleMinMax, maxOf } from '@/features/profiler/ui/kit/chartMath';

const median = (fn: () => void, runs = 31): number => {
  const ms = Array.from({ length: runs }, () => { const t = performance.now(); fn(); return performance.now() - t; });
  return ms.sort((a, b) => a - b)[runs >> 1];
};

describe('chart render math stays within 8 ms per frame', () => {
  it('flame graph layout of 2 000 boxes', () => {
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: i, depth: i % 40, startFraction: Math.floor(i / 40) / 50, widthFraction: 1 / 50, methodId: i, name: `m${i}`, samples: 1, ms: 1, merged: 0, category: 'user', selfMs: 0 }) as unknown as FlameRow);
    const index = buildIndex(rows);
    const t = median(() => layout(index, FULL_VIEW, { pxWidth: 1600, pxHeight: 800, rowHeight: 18, inverted: true }));
    console.log(`flame layout, 2 000 boxes: ${t.toFixed(2)} ms (median)`);
    expect(t).toBeLessThan(8);
  });
  it('down-sampling four 2 000-point series', () => {
    const time = Float64Array.from({ length: 2000 }, (_, i) => i * 15);
    const src = new ArraySource(time, [time.map((v) => Math.sin(v) * 100)]);
    const outT = new Float64Array(8000);
    const outV = new Float64Array(8000);
    const t = median(() => { for (let s = 0; s < 4; s++) { maxOf(src, [0]); downsampleMinMax(src, 0, 1600, outT, outV); } });
    console.log(`down-sample 4 × 2 000 points: ${t.toFixed(2)} ms (median)`);
    expect(t).toBeLessThan(8);
  });
});
