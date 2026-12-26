import { create } from 'zustand';
import type { MarkerRow, Series } from '../host/protocol';
import { ArraySource } from '../ui/kit/chartMath';

/** The master timeline's data: loaded by the Overview or by the timeline itself, shown for every view. */
export interface TimelineStore {
  sessionId: string | null;
  /** Every `timeline.series` answer by id (`cpu`, `cpu.ui`, `workingSet`, `gcHeap`, `allocRate`, …). */
  series: Record<string, Series>;
  cpu: ArraySource | null;
  /** Sample times are ms since the recording started. */
  durationMs: number;
  markers: MarkerRow[];
  /** The strip is collapsible; the choice survives view changes. */
  collapsed: boolean;
  set(sessionId: string, series: Series[] | undefined, markers: MarkerRow[] | undefined, durationMs: number): void;
  setCollapsed(c: boolean): void;
  clear(): void;
}

export const useTimeline = create<TimelineStore>((set) => ({
  sessionId: null, series: {}, cpu: null, durationMs: 0, markers: [], collapsed: false,
  set: (sessionId, series, markers, durationMs) => {
    const map: Record<string, Series> = {};
    for (const s of series ?? []) map[s.id] = s;
    const cpu = map.cpu;
    set({ sessionId, series: map, cpu: cpu ? new ArraySource(cpu.t, [cpu.v]) : null, markers: markers ?? [], durationMs });
  },
  setCollapsed: (collapsed) => set({ collapsed }),
  clear: () => set({ sessionId: null, series: {}, cpu: null, markers: [], durationMs: 0 }),
}));
