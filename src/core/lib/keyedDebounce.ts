/**
 * Debounces writes per key (e.g. one timer per page id) and keeps only the latest value.
 * `flush` forces everything pending to be written immediately; it is wired to
 * `visibilitychange`/`pagehide` so a typed title is never lost on tab close.
 */
export interface KeyedDebouncer<V> {
  schedule(key: string, value: V): void;
  flush(): Promise<void>;
  cancel(key: string): void;
  pendingCount(): number;
}

export function createKeyedDebouncer<V>(
  delayMs: number,
  write: (key: string, value: V) => Promise<void>,
  onError: (key: string, error: unknown) => void,
): KeyedDebouncer<V> {
  const pending = new Map<string, { value: V; timer: ReturnType<typeof setTimeout> }>();

  const run = async (key: string, value: V): Promise<void> => {
    try {
      await write(key, value);
    } catch (error) {
      onError(key, error);
    }
  };

  return {
    schedule(key, value) {
      const existing = pending.get(key);
      if (existing) clearTimeout(existing.timer);
      const timer = setTimeout(() => {
        pending.delete(key);
        void run(key, value);
      }, delayMs);
      pending.set(key, { value, timer });
    },
    async flush() {
      const entries = [...pending.entries()];
      pending.clear();
      for (const [, entry] of entries) clearTimeout(entry.timer);
      await Promise.all(entries.map(([key, entry]) => run(key, entry.value)));
    },
    cancel(key) {
      const existing = pending.get(key);
      if (existing) clearTimeout(existing.timer);
      pending.delete(key);
    },
    pendingCount: () => pending.size,
  };
}
