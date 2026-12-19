import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';

/** Split Preview (P2): files whose editor tab shows the preview pane docked on the right. Session-only, no persistence. */
interface SplitState { paths: Record<string, true>; has(path: string): boolean; toggle(path: string): void; close(path: string): void }

export const useSplitPreview = create<SplitState>((set, get) => ({
  paths: {},
  has: (path) => !!get().paths[normalizeKey(path)],
  toggle: (path) =>
    set((s) => {
      const k = normalizeKey(path);
      const next = { ...s.paths };
      if (next[k]) delete next[k];
      else next[k] = true;
      return { paths: next };
    }),
  close: (path) =>
    set((s) => {
      const next = { ...s.paths };
      delete next[normalizeKey(path)];
      return { paths: next };
    }),
}));
