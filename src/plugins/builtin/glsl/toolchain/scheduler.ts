// When to run the external validator: debounced, one run per document, a newer edit cancels the older run.
export type ValidatorMode = 'off' | 'onSave' | 'onType';
export const TYPE_DELAY_MS = 800;

export interface SchedulerHost {
  mode(): ValidatorMode;
  validate(key: string, signal: AbortSignal): Promise<void>;
  /** Results no longer match the text. */
  clear(key: string): void;
  /** A run threw (file system error…). */
  failed?(error: unknown): void;
}

export class ValidationScheduler {
  private readonly pending = new Map<string, { timer?: ReturnType<typeof setTimeout>; abort?: AbortController }>();

  constructor(private readonly host: SchedulerHost) {}

  opened(key: string): void {
    if (this.host.mode() !== 'off') this.schedule(key, 0);
  }

  saved(key: string): void {
    if (this.host.mode() !== 'off') this.schedule(key, 0);
  }

  edited(key: string): void {
    this.cancel(key);
    this.host.clear(key);
    if (this.host.mode() === 'onType') this.schedule(key, TYPE_DELAY_MS);
  }

  closed(key: string): void {
    this.cancel(key);
    this.host.clear(key);
  }

  dispose(): void {
    for (const key of [...this.pending.keys()]) this.cancel(key);
  }

  private cancel(key: string): void {
    const entry = this.pending.get(key);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.abort?.abort();
    this.pending.delete(key);
  }

  private schedule(key: string, delay: number): void {
    this.cancel(key);
    const entry: { timer?: ReturnType<typeof setTimeout>; abort?: AbortController } = {};
    this.pending.set(key, entry);
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      entry.abort = new AbortController();
      void this.host
        .validate(key, entry.abort.signal)
        .catch((error: unknown) => this.host.failed?.(error))
        .finally(() => {
          if (this.pending.get(key) === entry) this.pending.delete(key);
        });
    }, delay);
  }
}
