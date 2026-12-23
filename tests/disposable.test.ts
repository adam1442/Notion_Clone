import { describe, expect, it } from 'vitest';
import { DisposableStore, toDisposable } from '@/core/disposable';

describe('core/disposable', () => {
  it('runs a disposer exactly once', () => {
    let calls = 0;
    const disposable = toDisposable(() => {
      calls += 1;
    });
    disposable.dispose();
    disposable.dispose();
    expect(calls).toBe(1);
  });

  it('disposes everything in a store and disposes late additions immediately', () => {
    const order: string[] = [];
    const store = new DisposableStore();
    store.addFn(() => order.push('a'));
    store.addFn(() => order.push('b'));
    store.dispose();
    store.addFn(() => order.push('late'));
    store.dispose();
    expect(order).toEqual(['a', 'b', 'late']);
  });
});
