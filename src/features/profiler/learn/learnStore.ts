import { create } from 'zustand';

/** `article === null` with `open` = the list of articles. */
export const useLearn = create<{ open: boolean; article: string | null; show(article?: string | null): void; close(): void }>((set) => ({
  open: false, article: null,
  show: (article = null) => set({ open: true, article }),
  close: () => set({ open: false }),
}));
