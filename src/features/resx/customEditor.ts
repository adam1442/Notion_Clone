import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';

export const isResxPath = (p: string | null | undefined): p is string => !!p && /\.resx$/i.test(p);

/** Per-file toggle between the grid editor and the raw XML (Monaco) view. */
export const useResxView = create<{ xml: Record<string, boolean>; setXml(path: string, on: boolean): void }>((set) => ({
  xml: {},
  setXml: (path, on) => set((s) => ({ xml: { ...s.xml, [normalizeKey(path)]: on } })),
}));

export interface ResxNavTarget { path: string; name?: string; culture?: string; onlyMissing?: boolean }

/** Report → grid navigation (“jump to row”). Consumed once by the grid that shows the file. */
export const useResxNav = create<{ target: ResxNavTarget | null; go(t: ResxNavTarget | null): void }>((set) => ({ target: null, go: (target) => set({ target }) }));

/** Bumped after every write so completion caches know the keys changed. */
export const resxVersion = { value: 0 };
