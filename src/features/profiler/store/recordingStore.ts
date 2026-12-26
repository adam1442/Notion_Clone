import { create } from 'zustand';
import { publishStatus } from '../ide/statusStore';
import { IDLE, reduce, type RecEvent, type RecModel } from '../model/recordingMachine';
import type { ProfileContext } from '../model/targets';

export interface RecordingExtras {
  /** Plain-language notes from the pre-flight check (low memory, low disk, Debug build…). */
  notes: string[];
  debugBuild: boolean;
  /** Set when the IDE built the project itself in Release. */
  builtRelease: boolean;
  context: ProfileContext | null;
  /** Moments marked by the user during this recording (elapsed ms). */
  bookmarks: number[];
  /** Planned length of the recording in ms (0 = until stopped). */
  plannedMs: number;
}

const EXTRAS: RecordingExtras = { notes: [], debugBuild: false, builtRelease: false, context: null, bookmarks: [], plannedMs: 0 };

export interface RecordingStore extends RecordingExtras {
  /** One object so a transition replaces it in one step; components select fields (`useRecording((s) => s.m.state)`). */
  m: RecModel;
  dispatch(e: RecEvent): void;
  patch(p: Partial<RecordingExtras>): void;
  addBookmark(elapsedMs: number): void;
}

export const useRecording = create<RecordingStore>((set, get) => ({
  m: IDLE,
  ...EXTRAS,
  dispatch: (e) => {
    const next = reduce(get().m, e);
    if (next === get().m) return;
    set(e.type === 'prepare' ? { m: next, ...EXTRAS, bookmarks: [] } : { m: next });
    publishStatus({ phase: next.state === 'preparing' || next.state === 'recording' || next.state === 'stopping' || next.state === 'analyzing' ? next.state : 'idle', elapsedMs: next.elapsedMs, lostEvents: next.lostEvents });
  },
  patch: (p) => set(p),
  addBookmark: (elapsedMs) => set((s) => ({ bookmarks: [...s.bookmarks, elapsedMs] })),
}));

export const recordingState = (): RecModel => useRecording.getState().m;
