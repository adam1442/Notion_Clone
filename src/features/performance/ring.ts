/** Fixed-capacity time-series ring buffer (typed arrays; no allocation per sample). Series values may be NaN = “not available”. */
export class SeriesRing {
  readonly t: Float64Array;
  readonly v: Float64Array[];
  private head = 0;
  private count = 0;

  constructor(readonly capacity: number, readonly seriesCount: number) {
    this.t = new Float64Array(capacity);
    this.v = Array.from({ length: seriesCount }, () => new Float64Array(capacity));
  }

  get length(): number { return this.count; }

  push(time: number, values: readonly number[]): void {
    const i = (this.head + this.count) % this.capacity;
    this.t[i] = time;
    for (let s = 0; s < this.seriesCount; s++) this.v[s][i] = values[s] ?? NaN;
    if (this.count < this.capacity) this.count++;
    else this.head = (this.head + 1) % this.capacity;
  }

  /** i = 0 is the oldest sample. */
  timeAt(i: number): number { return this.t[(this.head + i) % this.capacity]; }
  valueAt(series: number, i: number): number { return this.v[series][(this.head + i) % this.capacity]; }
  last(series: number): number { return this.count ? this.valueAt(series, this.count - 1) : NaN; }

  clear(): void { this.head = 0; this.count = 0; }

  /** CSV text with a header; empty cells for NaN. */
  toCsv(names: readonly string[]): string {
    const rows = ['time,' + names.join(',')];
    for (let i = 0; i < this.count; i++) {
      const cells = names.map((_, s) => { const x = this.valueAt(s, i); return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : ''; });
      rows.push([new Date(this.timeAt(i)).toISOString(), ...cells].join(','));
    }
    return rows.join('\n');
  }
}
