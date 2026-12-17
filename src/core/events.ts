import type { Unsubscribe } from '@/platform/types';
import { createLogger } from './log';

const log = createLogger('events');

/** Minimal typed event emitter. `event` is a bound subscribe function that can be passed around. */
export class Emitter<T> {
  private readonly listeners = new Set<(e: T) => void>();

  readonly event = (cb: (e: T) => void): Unsubscribe => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  fire(e: T): void {
    for (const l of Array.from(this.listeners)) {
      try {
        l(e);
      } catch (err) {
        log.error('listener threw', err);
      }
    }
  }

  get size(): number {
    return this.listeners.size;
  }

  dispose(): void {
    this.listeners.clear();
  }
}
