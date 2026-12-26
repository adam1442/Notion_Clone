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

/** Live mini-gauge (CPU %, working set) while the app runs under the profiler, and "a recording just finished" for the Run window banner. */
export interface ProfilerGauge { live: boolean; cpu: number | null; mb: number | null; finished: boolean }
export const useProfilerGauge = create<ProfilerGauge>(() => ({ live: false, cpu: null, mb: null, finished: false }));

export function publishGauge(g: Partial<Pick<ProfilerGauge, 'live' | 'cpu' | 'mb' | 'finished'>>): void {
  const s = useProfilerGauge.getState();
  const next = { ...s, ...g };
  if (next.cpu !== null) next.cpu = Math.round(next.cpu);
  if (next.mb !== null) next.mb = Math.round(next.mb);
  if (next.live !== s.live || next.cpu !== s.cpu || next.mb !== s.mb || next.finished !== s.finished) useProfilerGauge.setState(next);
}

export function publishStatus(p: ProfilerStatus): void {
  const s = useProfilerStatus.getState();
  if (s.phase !== 'idle' && p.phase === 'idle') publishGauge({ finished: true });
  else if (p.phase === 'preparing') publishGauge({ finished: false });
  // Whole seconds only: the widget re-renders once a second at most.
  if (s.phase !== p.phase || Math.floor(s.elapsedMs / 1000) !== Math.floor(p.elapsedMs / 1000) || s.lostEvents !== p.lostEvents) useProfilerStatus.setState(p);
}
