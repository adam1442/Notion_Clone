import { create } from 'zustand';

/** Tool-window binding: follow the active editor (default) or stay pinned to one file. The split pane is always bound to its own tab. */
export const usePreviewPin = create<{ pinned: string | null; pin(path: string): void; unpin(): void }>((set) => ({
  pinned: null,
  pin: (path) => set({ pinned: path }),
  unpin: () => set({ pinned: null }),
}));
