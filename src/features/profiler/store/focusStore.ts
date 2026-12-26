import { create } from 'zustand';
import type { MarkerRow } from '../host/protocol';

/** "Show this event": the master timeline sets it, the page of that event reads it once (`nonce` changes each time). */
export interface FocusState { event: Pick<MarkerRow, 'kind' | 'startMs' | 'durationMs' | 'label'> | null; nonce: number; focus(e: FocusState['event']): void; clear(): void }
export const useFocus = create<FocusState>((set, get) => ({
  event: null, nonce: 0,
  focus: (event) => set({ event, nonce: get().nonce + 1 }),
  clear: () => set({ event: null }),
}));
