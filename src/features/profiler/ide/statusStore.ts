import { create } from 'zustand';

/**
 * The only profiler state that lives in the main bundle: just enough for the status-bar widget. The (lazy) recording store
 * publishes into it, so the IDE shows the red dot without loading any profiler code before the first recording.
 */
export interface ProfilerStatus {
  phase: 'idle' | 'preparing' | 'recording' | 'stopping' | 'analyzing';
  elapsedMs: number;
  lostEvents: number | null;
}

export const useProfilerStatus = create<ProfilerStatus>(() => ({ phase: 'idle', elapsedMs: 0, lostEvents: null }));

export function publishStatus(p: ProfilerStatus): void {
  const s = useProfilerStatus.getState();
  // Whole seconds only: the widget re-renders once a second at most.
  if (s.phase !== p.phase || Math.floor(s.elapsedMs / 1000) !== Math.floor(p.elapsedMs / 1000) || s.lostEvents !== p.lostEvents) useProfilerStatus.setState(p);
}
