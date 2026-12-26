import { create } from 'zustand';
import type { MarkerRow, Series } from '../host/protocol';
import { ArraySource } from '../ui/kit/chartMath';

/** The master timeline's data (loaded by the Overview, shown by the shell for every view). */
export interface TimelineStore {
  sessionId: string | null;
  cpu: ArraySource | null;
  /** Sample times are ms since the recording started. */
  durationMs: number;
  markers: MarkerRow[];
  set(sessionId: string, series: Series[] | undefined, markers: MarkerRow[] | undefined, durationMs: number): void;
  clear(): void;
}

export const useTimeline = create<TimelineStore>((set) => ({
  sessionId: null, cpu: null, durationMs: 0, markers: [],
  set: (sessionId, series, markers, durationMs) => {
    const cpu = series?.find((s) => s.id === 'cpu');
    set({ sessionId, cpu: cpu ? new ArraySource(cpu.t, [cpu.v]) : null, markers: markers ?? [], durationMs });
  },
  clear: () => set({ sessionId: null, cpu: null, markers: [], durationMs: 0 }),
}));
