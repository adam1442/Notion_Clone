import type { Unsubscribe } from '@/platform/types';

export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  cancel(): void;
  flush(): void;
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: A | null = null;
  const run = (): void => {
    timer = null;
    if (lastArgs) {
      const a = lastArgs;
      lastArgs = null;
      fn(...a);
    }
  };
  const d = ((...args: A) => {
    lastArgs = args;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(run, ms);
  }) as Debounced<A>;
  d.cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    lastArgs = null;
  };
  d.flush = () => {
    if (timer !== null) clearTimeout(timer);
    run();
  };
  return d;
}

/** Leading + trailing throttle. */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  return (...args: A) => {
    const now = Date.now();
    const remaining = ms - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
      return;
    }
    pending = args;
    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        if (pending) {
          const p = pending;
          pending = null;
          fn(...p);
        }
      }, remaining);
    }
  };
}

export class Deferred<T> {
  readonly promise: Promise<T>;
  resolve!: (v: T | PromiseLike<T>) => void;
  reject!: (e: unknown) => void;
  constructor() {
    this.promise = new Promise<T>((res, rej) => {
      this.resolve = res;
      this.reject = rej;
    });
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface CancellationToken {
  readonly isCancellationRequested: boolean;
  onCancellationRequested(cb: () => void): Unsubscribe;
}

export class CancellationTokenSource {
  private cancelled = false;
  private readonly cbs = new Set<() => void>();

  readonly token: CancellationToken;

  constructor() {
    const src = this;
    this.token = {
      get isCancellationRequested() {
        return src.cancelled;
      },
      onCancellationRequested(cb) {
        if (src.cancelled) {
          cb();
          return () => undefined;
        }
        src.cbs.add(cb);
        return () => {
          src.cbs.delete(cb);
        };
      },
    };
  }

  cancel(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    for (const cb of Array.from(this.cbs)) cb();
    this.cbs.clear();
  }

  dispose(): void {
    this.cbs.clear();
  }
}

/** Runs `cb` when the browser is idle (falls back to a timeout). Returns a cancel function. */
export function scheduleIdle(cb: () => void, timeoutMs = 300): () => void {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    const h = window.requestIdleCallback(() => cb(), { timeout: timeoutMs });
    return () => window.cancelIdleCallback(h);
  }
  const t = setTimeout(cb, 16);
  return () => clearTimeout(t);
}

export function isPageVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

export function onVisibilityChange(cb: (visible: boolean) => void): Unsubscribe {
  const handler = (): void => cb(isPageVisible());
  document.addEventListener('visibilitychange', handler);
  return () => document.removeEventListener('visibilitychange', handler);
}

/** setInterval that is paused while the window is hidden (saves CPU on weak machines). */
export function setVisibleInterval(cb: () => void, ms: number): Unsubscribe {
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = (): void => {
    if (timer === null) timer = setInterval(cb, ms);
  };
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  if (isPageVisible()) start();
  const off = onVisibilityChange((v) => (v ? (cb(), start()) : stop()));
  return () => {
    stop();
    off();
  };
}
