import { detachString } from '@/core/strings';
import { Emitter } from '@/core/events';
import type { LatencySample, TrafficEntry } from '../rpc/jsonrpc';

const MAX_TRAFFIC = 400;
const MAX_SAMPLES = 2000;
/** One didOpen / semantic-token message can be megabytes; only the head of each is retained. */
const MAX_JSON = 8 * 1024;
let entries: TrafficEntry[] = [];
let samples: LatencySample[] = [];

/** Dev-tool data: JSON-RPC traffic (only while tracing) and request latency samples (always, cheap). */
export const trafficStore = {
  enabled: false,
  onChange: new Emitter<void>(),
  push(e: TrafficEntry): void {
    entries.push(e.json.length > MAX_JSON ? { ...e, json: `${detachString(e.json.slice(0, MAX_JSON))}… (${e.json.length} characters)` } : e);
    if (entries.length > MAX_TRAFFIC) entries = entries.slice(-MAX_TRAFFIC);
    this.onChange.fire();
  },
  sample(s: LatencySample): void {
    samples.push(s);
    if (samples.length > MAX_SAMPLES) samples = samples.slice(-MAX_SAMPLES);
  },
  entries: (): readonly TrafficEntry[] => entries,
  clear(): void {
    entries = [];
    samples = [];
    this.onChange.fire();
  },
  /** Buckets: <5, <20, <50, <100, <250, <1000, ≥1000 ms. */
  histogram(): { label: string; count: number }[] {
    const edges = [5, 20, 50, 100, 250, 1000, Infinity];
    const labels = ['<5 ms', '<20', '<50', '<100', '<250', '<1000', '≥1 s'];
    const counts = edges.map(() => 0);
    for (const s of samples) counts[edges.findIndex((e) => s.ms < e)]++;
    return labels.map((label, i) => ({ label, count: counts[i] }));
  },
  perMethod(): { method: string; n: number; avg: number; max: number }[] {
    const m = new Map<string, { n: number; sum: number; max: number }>();
    for (const s of samples) {
      const e = m.get(s.method) ?? { n: 0, sum: 0, max: 0 };
      e.n++;
      e.sum += s.ms;
      e.max = Math.max(e.max, s.ms);
      m.set(s.method, e);
    }
    return Array.from(m, ([method, e]) => ({ method, n: e.n, avg: e.sum / e.n, max: e.max })).sort((a, b) => b.n - a.n);
  },
};
