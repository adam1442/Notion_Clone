import type { KeyValueStore } from '@/platform/types';

const INDEX = 'sessions.index';
const PREFIX = 'workspace:';
const KEEP = new Set(['workspace:last']);
export const SESSION_BUDGET_BYTES = 2 * 1024 * 1024;

type Index = Record<string, { t: number; size: number }>;

/**
 * Wraps the KeyValueStore: per-workspace session records (`workspace:<hash>`) are tracked in an index and, when they
 * exceed ~2 MB in total, the least recently written workspaces are evicted (LRU).
 */
export function withSessionCap(inner: KeyValueStore, budget = SESSION_BUDGET_BYTES): KeyValueStore {
  let index: Promise<Index> | null = null;
  const load = (): Promise<Index> => (index ??= inner.get<Index>(INDEX).then((i) => i ?? {}, () => ({})));
  return {
    get: (k) => inner.get(k),
    delete: async (k) => {
      await inner.delete(k);
      if (k.startsWith(PREFIX) && !KEEP.has(k)) { const i = await load(); delete i[k]; await inner.set(INDEX, i); }
    },
    async set(k, v) {
      await inner.set(k, v);
      if (!k.startsWith(PREFIX) || KEEP.has(k)) return;
      const i = await load();
      i[k] = { t: Date.now(), size: JSON.stringify(v)?.length ?? 0 };
      let total = Object.values(i).reduce((a, b) => a + b.size, 0);
      if (total > budget) {
        for (const [key, meta] of Object.entries(i).sort((a, b) => a[1].t - b[1].t)) {
          if (total <= budget || key === k) break;
          await inner.delete(key);
          total -= meta.size;
          delete i[key];
        }
      }
      await inner.set(INDEX, i);
    },
  };
}
