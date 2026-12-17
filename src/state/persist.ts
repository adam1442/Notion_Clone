import type { StoreApi } from 'zustand';
import { debounce } from '@/core/async';
import { createLogger } from '@/core/log';
import { platformReady } from '@/app/services';

const log = createLogger('persist');

const flushers = new Set<() => void>();

/** Registers a function that writes pending (debounced) state immediately. */
export function registerFlush(fn: () => void): void {
  flushers.add(fn);
}

/** Writes every pending debounced save now (called on `visibilitychange: hidden` and `beforeunload`). */
export function flushPersistence(): void {
  for (const f of flushers) {
    try { f(); } catch (err) { log.warn('flush failed', err); }
  }
}

/**
 * Loads `key` from the platform KeyValueStore into the zustand store, then saves changes (debounced).
 * Stores render with defaults first, so the shell never blocks on storage.
 */
export async function persistStore<S, P>(
  store: StoreApi<S>,
  key: string,
  pick: (s: S) => P,
  merge: (saved: P, current: S) => Partial<S>,
): Promise<void> {
  const platform = await platformReady;
  try {
    const saved = await platform.store.get<P>(key);
    if (saved !== undefined) store.setState(merge(saved, store.getState()));
  } catch (err) {
    log.warn(`could not load ${key}`, err);
  }
  let last = JSON.stringify(pick(store.getState()));
  const save = debounce(() => {
    void platform.store.set(key, pick(store.getState()));
  }, 500);
  registerFlush(() => save.flush());
  store.subscribe((s) => {
    const next = JSON.stringify(pick(s));
    if (next === last) return;
    last = next;
    save();
  });
}
