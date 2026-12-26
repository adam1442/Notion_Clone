import { create } from 'zustand';
import { GUIDE } from '../strings.guide';

/** First-run tour: shown once, skippable, re-openable. `step === null` = not showing. */
export const TOUR_KEY = 'kekenik.profiler.tour.v1';
export const TOUR_LENGTH = GUIDE.tour.steps.length;

const seen = (): boolean => { try { return localStorage.getItem(TOUR_KEY) === 'seen'; } catch { return true; } };
const markSeen = (): void => { try { localStorage.setItem(TOUR_KEY, 'seen'); } catch { /* shown again next time */ } };

interface TourState { step: number | null; startIfFirstRun(): void; start(): void; next(): void; back(): void; close(): void }

export const useTour = create<TourState>((set, get) => ({
  step: null,
  startIfFirstRun: () => { if (!seen() && get().step === null) set({ step: 0 }); },
  start: () => set({ step: 0 }),
  next: () => { const s = get().step; if (s === null) return; if (s >= TOUR_LENGTH - 1) get().close(); else set({ step: s + 1 }); },
  back: () => { const s = get().step; if (s !== null && s > 0) set({ step: s - 1 }); },
  close: () => { markSeen(); set({ step: null }); },
}));
