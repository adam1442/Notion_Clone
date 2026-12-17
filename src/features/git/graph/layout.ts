/**
 * Commit-graph lane assignment (pure, incremental).
 * Rows are drawn in a canvas strip: for each row, `ins` run from the top edge to the commit dot, `outs` from the dot to the
 * bottom edge, `passes` run straight through. Colors are stable per lane while it is alive.
 */
export interface GraphInput {
  hash: string;
  parents: string[];
}

export interface GraphRow {
  lane: number;
  color: number;
  passes: { lane: number; color: number }[];
  ins: { from: number; color: number }[];
  outs: { to: number; color: number }[];
  /** Number of lanes needed to draw this row. */
  width: number;
}

interface Col {
  hash: string;
  color: number;
}

export class GraphLayout {
  private cols: (Col | null)[] = [];
  private nextColor = 0;
  readonly rows: GraphRow[] = [];
  /** Widest row so far (used for the column width). */
  maxWidth = 1;

  reset(): void {
    this.cols = [];
    this.nextColor = 0;
    this.rows.length = 0;
    this.maxWidth = 1;
  }

  private firstFree(): number {
    const i = this.cols.findIndex((c) => c === null);
    return i < 0 ? this.cols.length : i;
  }

  private find(hash: string): number {
    return this.cols.findIndex((c) => c?.hash === hash);
  }

  append(commits: readonly GraphInput[]): void {
    for (const c of commits) this.rows.push(this.place(c));
  }

  private place(c: GraphInput): GraphRow {
    const matching: number[] = [];
    this.cols.forEach((col, i) => {
      if (col?.hash === c.hash) matching.push(i);
    });
    let lane: number;
    let color: number;
    if (matching.length > 0) {
      lane = matching[0] ?? 0;
      color = this.cols[lane]?.color ?? 0;
    } else {
      lane = this.firstFree();
      color = this.nextColor++;
    }
    const ins = matching.map((i) => ({ from: i, color: this.cols[i]?.color ?? 0 }));
    const passes: { lane: number; color: number }[] = [];
    this.cols.forEach((col, i) => {
      if (col && !matching.includes(i)) passes.push({ lane: i, color: col.color });
    });
    for (const i of matching) this.cols[i] = null;

    const outs: { to: number; color: number }[] = [];
    c.parents.forEach((p, k) => {
      if (k === 0) {
        // The first parent always continues in this lane. If another lane already waits for the same commit, both lanes
        // stay open and converge (all matching lanes are consumed when the parent row arrives).
        this.cols[lane] = { hash: p, color };
        outs.push({ to: lane, color });
        return;
      }
      const existing = this.find(p);
      if (existing >= 0) {
        outs.push({ to: existing, color: this.cols[existing]?.color ?? color });
      } else {
        const l = this.firstFree();
        const col = this.nextColor++;
        this.cols[l] = { hash: p, color: col };
        outs.push({ to: l, color: col });
      }
    });
    while (this.cols.length > 0 && this.cols[this.cols.length - 1] === null) this.cols.pop();

    let width = lane + 1;
    for (const i of ins) width = Math.max(width, i.from + 1);
    for (const o of outs) width = Math.max(width, o.to + 1);
    for (const p of passes) width = Math.max(width, p.lane + 1);
    this.maxWidth = Math.max(this.maxWidth, width);
    return { lane, color, passes, ins, outs, width };
  }
}

export const LANE_COLORS = ['#5B9BF0', '#E8743B', '#5FAD65', '#C77DD8', '#E1A33D', '#3CC2C2', '#D6477B', '#9AA84A'];
