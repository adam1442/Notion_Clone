import type { Disposable } from '@/platform/types';

export function toDisposable(fn: () => void): Disposable {
  let done = false;
  return {
    dispose() {
      if (done) return;
      done = true;
      fn();
    },
  };
}

/** Collects disposables and releases them together. Adding after dispose disposes immediately. */
export class DisposableStore implements Disposable {
  private readonly items = new Set<Disposable>();
  private isDisposed = false;

  get disposed(): boolean {
    return this.isDisposed;
  }

  add<T extends Disposable>(d: T): T {
    if (this.isDisposed) d.dispose();
    else this.items.add(d);
    return d;
  }

  addFn(fn: () => void): Disposable {
    return this.add(toDisposable(fn));
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    for (const d of this.items) d.dispose();
    this.items.clear();
  }
}
