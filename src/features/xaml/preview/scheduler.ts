/**
 * Render scheduler of the preview sessions (W4). The host is single threaded, so exactly ONE render is in flight:
 *  • the active editor's session goes first, visible split panes follow in FIFO order;
 *  • latest wins per session (a new request supersedes the queued one, or cancels + replays the one in flight — typing and
 *    saving only queue the replay, so a slow render is never starved);
 *  • starvation-free: after `agingEvery` consecutive active picks the oldest waiting background session is served.
 * Pure TypeScript: `run` and `onCancelInFlight` are injected.
 */
export type Priority = 'active' | 'background';
export interface JobToken { cancelled: boolean }

export class RenderScheduler {
  private readonly queue = new Map<string, Priority>();
  private current: { key: string; token: JobToken } | null = null;
  private replay: Priority | null = null;
  private pumping = false;
  private activeStreak = 0;
  private idleWaiters: (() => void)[] = [];
  /** Order in which jobs were started (diagnostics + tests). */
  readonly started: string[] = [];

  constructor(
    private readonly run: (key: string, prio: Priority, token: JobToken) => Promise<void>,
    private readonly onCancelInFlight: (key: string) => void = () => undefined,
    private readonly agingEvery = 3,
  ) {}

  request(key: string, prio: Priority, keepInFlight = false): void {
    if (this.current?.key === key) {
      this.replay = prio === 'active' || this.replay === 'active' ? 'active' : 'background';
      // `keepInFlight` (typing / saving): the running render finishes and is shown, exactly one follow-up is queued.
      if (keepInFlight) return;
      this.current.token.cancelled = true;
      this.onCancelInFlight(key);
      return;
    }
    const prev = this.queue.get(key);
    this.queue.set(key, prev === 'active' || prio === 'active' ? 'active' : 'background'); // keeps the FIFO position of an already queued session
    void this.pump();
  }

  /** The focused tab changed: re-rank everything that is still waiting. */
  reprioritize(rank: (key: string) => Priority): void {
    for (const k of [...this.queue.keys()]) this.queue.set(k, rank(k));
    if (this.current && this.replay) this.replay = rank(this.current.key);
  }

  cancel(key: string): void {
    this.queue.delete(key);
    if (this.current?.key === key) {
      this.replay = null;
      this.current.token.cancelled = true;
      this.onCancelInFlight(key);
    }
  }

  cancelAll(): void {
    for (const k of [...this.queue.keys()]) this.cancel(k);
    if (this.current) this.cancel(this.current.key);
  }

  isBusy(key?: string): boolean {
    return key === undefined ? !!this.current || this.queue.size > 0 : this.current?.key === key || this.queue.has(key);
  }
  get inFlight(): string | null {
    return this.current?.key ?? null;
  }
  get waiting(): string[] {
    return [...this.queue.keys()];
  }

  idle(): Promise<void> {
    return this.isBusy() ? new Promise((r) => this.idleWaiters.push(r)) : Promise.resolve();
  }

  private pick(): [string, Priority] | null {
    let active: [string, Priority] | null = null;
    let background: [string, Priority] | null = null;
    for (const e of this.queue) {
      if (e[1] === 'active') active ??= e;
      else background ??= e;
      if (active && background) break;
    }
    if (active && background && this.activeStreak >= this.agingEvery) {
      this.activeStreak = 0;
      return background;
    }
    if (active) {
      this.activeStreak = background ? this.activeStreak + 1 : 0;
      return active;
    }
    this.activeStreak = 0;
    return background;
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const n = this.pick();
        if (!n) break;
        const [key, prio] = n;
        this.queue.delete(key);
        const token: JobToken = { cancelled: false };
        this.current = { key, token };
        this.started.push(key);
        try {
          await this.run(key, prio, token);
        } catch {
          /* the job reports its own errors */
        }
        this.current = null;
        if (this.replay) {
          this.queue.set(key, this.replay);
          this.replay = null;
        }
      }
    } finally {
      this.pumping = false;
      const w = this.idleWaiters;
      this.idleWaiters = [];
      for (const r of w) r();
    }
  }
}
