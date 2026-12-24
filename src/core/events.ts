import type { Unsubscribe } from '@/platform/types';
import { createLogger } from './log';
import { trackFn } from './registrationScope';

const log = createLogger('events');

/** Minimal typed event emitter. `event` is a bound subscribe function that can be passed around. */
export class Emitter<T> {
  private readonly listeners = new Set<(e: T) => void>();

  readonly event = (cb: (e: T) => void): Unsubscribe => {
    this.listeners.add(cb);
    // Inside a plugin's registration scope the listener is removed automatically when the plugin is disabled.
    return trackFn(() => {
      this.listeners.delete(cb);
    });
  };

  fire(e: T): void {
    for (const l of Array.from(this.listeners)) {
      try {
        l(e);
      } catch (err) {
        const where = err instanceof Error && err.stack ? err.stack.split('\n').slice(1, 4).map((s) => s.trim()).join(' <- ') : '';
        log.error(`listener threw ${err instanceof Error ? err.message : String(err)}${where ? ` @ ${where}` : ''}`);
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
