import { create } from 'zustand';
import { persistStore } from '@/state/persist';

/** Persisted action usage counters (Find Action ranks by frequency + match score). */
interface UsageState {
  counts: Record<string, number>;
  record(id: string): void;
  clear(): void;
}

export const useActionUsage = create<UsageState>((set) => ({
  counts: {},
  record: (id) => set((s) => ({ counts: { ...s.counts, [id]: (s.counts[id] ?? 0) + 1 } })),
  clear: () => set({ counts: {} }),
}));

export function hydrateActionUsage(): Promise<void> {
  return persistStore<UsageState, Record<string, number>>(
    useActionUsage,
    'actions.usage',
    (s) => s.counts,
    (saved) => ({ counts: saved && typeof saved === 'object' ? saved : {} }),
  );
}
