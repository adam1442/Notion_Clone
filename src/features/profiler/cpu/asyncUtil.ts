/** Small, pure helpers for the CPU views (sequence guard, page cache, history). Unit-tested in tests/profiler/cpuLogic.test.ts. */

/** Sequence numbers: only the newest request may publish its answer; older ones are dropped. */
export class Latest {
  private n = 0;
  begin(): number { return ++this.n; }
  isCurrent(token: number): boolean { return token === this.n; }
  /** Invalidates everything in flight (the view closes or the data is replaced). */
  invalidate(): void { this.n++; }
}

/** Cancellation is not an error to show. */
export const isCancelled = (e: unknown): boolean => (e as { code?: string } | null)?.code === 'E_CANCELLED' || (e as { name?: string } | null)?.name === 'AbortError';

/**
 * Rows of a very long list, fetched one page at a time and kept only while near the viewport (`maxPages` pages, oldest dropped first),
 * so the WebView never holds more than what is on screen plus a little.
 */
export class PagedRows<T> {
  private readonly pages = new Map<number, readonly T[]>();
  private readonly asked = new Set<number>();
  total = 0;
  constructor(readonly pageSize = 100, private readonly maxPages = 6) {}

  pageOf(index: number): number { return Math.floor(index / this.pageSize); }
  get(index: number): T | undefined { return this.pages.get(this.pageOf(index))?.[index % this.pageSize]; }
  /** True exactly once per page until `clear`: the caller should start the fetch now. */
  needs(index: number): boolean {
    const p = this.pageOf(index);
    if (this.pages.has(p) || this.asked.has(p) || index >= this.total) return false;
    this.asked.add(p);
    return true;
  }
  /** A failed fetch may be retried. */
  forget(page: number): void { this.asked.delete(page); }
  set(page: number, rows: readonly T[]): void {
    this.pages.delete(page);
    this.pages.set(page, rows);
    this.asked.add(page);
    while (this.pages.size > this.maxPages) {
      const oldest = this.pages.keys().next().value as number;
      this.pages.delete(oldest);
      this.asked.delete(oldest);
    }
  }
  get loadedPages(): number { return this.pages.size; }
  clear(total = 0): void { this.pages.clear(); this.asked.clear(); this.total = total; }
}

/** Back / forward history of the Callers & callees panel. */
export class NavHistory<T> {
  private items: T[] = [];
  private at = -1;
  constructor(private readonly max = 50) {}
  get current(): T | undefined { return this.items[this.at]; }
  get canBack(): boolean { return this.at > 0; }
  get canForward(): boolean { return this.at < this.items.length - 1; }
  push(item: T, same: (a: T, b: T) => boolean = Object.is): void {
    if (this.current !== undefined && same(this.current, item)) return;
    this.items = this.items.slice(0, this.at + 1);
    this.items.push(item);
    if (this.items.length > this.max) this.items.shift();
    this.at = this.items.length - 1;
  }
  back(): T | undefined { if (this.canBack) this.at--; return this.current; }
  forward(): T | undefined { if (this.canForward) this.at++; return this.current; }
  clear(): void { this.items = []; this.at = -1; }
}
