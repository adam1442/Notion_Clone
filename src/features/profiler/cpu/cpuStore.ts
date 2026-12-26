import { create } from 'zustand';
import type { Method, SampleFilter } from '../host/protocol';
import { NavHistory } from './asyncUtil';

export type CpuTab = 'hotspots' | 'calltree' | 'flame' | 'callers';
export type SortKey = 'exclusive' | 'inclusive' | 'name';

export interface SelectedMethod { methodId: number; method: Method; selfMs?: number; totalMs?: number }

export interface CpuState {
  tab: CpuTab;
  samples: SampleFilter;
  includeIdle: boolean;
  /** `null` = follow the mode (on in Simple, off in Advanced). */
  myCode: boolean | null;
  threads: number[] | null;
  search: string;
  sort: { key: SortKey; desc: boolean };
  collapseExternal: boolean;
  reverse: boolean;
  selected: SelectedMethod | null;
  compareId: string | null;
  /** One-shot requests from row actions to the target view (`nonce` makes the same request repeatable). */
  flameFind: { text: string; nonce: number } | null;
  treeFocus: { methodId: number; nonce: number } | null;
  coachSeen: Readonly<Record<string, true>>;
  /** Bumped when the history changes, so the panel re-renders its back/forward buttons. */
  historyRev: number;
  set(patch: Partial<Omit<CpuState, 'set' | 'select' | 'navigate' | 'back' | 'forward' | 'reset' | 'dismissCoach' | 'findInFlame' | 'showInTree'>>): void;
  /** Selects a method without touching the history. */
  select(s: SelectedMethod | null): void;
  /** Selects and records in the Callers & callees history. */
  navigate(s: SelectedMethod): void;
  back(): void;
  forward(): void;
  findInFlame(name: string): void;
  showInTree(methodId: number): void;
  dismissCoach(id: string): void;
  reset(): void;
}

export const history = new NavHistory<SelectedMethod>();
const COACH_KEY = 'kekenik.profiler.coach';

function loadCoach(): Record<string, true> {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(COACH_KEY);
    return raw ? (JSON.parse(raw) as Record<string, true>) : {};
  } catch { return {}; }
}

let nonce = 0;
const DEFAULTS = {
  tab: 'hotspots' as CpuTab, samples: 'all' as SampleFilter, includeIdle: false, myCode: null as boolean | null, threads: null as number[] | null, search: '',
  sort: { key: 'exclusive' as SortKey, desc: true }, collapseExternal: false, reverse: false, selected: null as SelectedMethod | null, compareId: null as string | null,
  flameFind: null, treeFocus: null,
};

export const useCpuStore = create<CpuState>((set, get) => ({
  ...DEFAULTS,
  coachSeen: loadCoach(),
  historyRev: 0,
  set: (patch) => set(patch),
  select: (selected) => set({ selected }),
  navigate: (s) => { history.push(s, (a, b) => a.methodId === b.methodId); set((st) => ({ selected: s, historyRev: st.historyRev + 1 })); },
  back: () => { const s = history.back(); if (s) set((st) => ({ selected: s, historyRev: st.historyRev + 1 })); },
  forward: () => { const s = history.forward(); if (s) set((st) => ({ selected: s, historyRev: st.historyRev + 1 })); },
  findInFlame: (text) => set({ tab: 'flame', flameFind: { text, nonce: ++nonce } }),
  showInTree: (methodId) => set({ tab: 'calltree', reverse: true, treeFocus: { methodId, nonce: ++nonce } }),
  dismissCoach: (id) => {
    const coachSeen = { ...get().coachSeen, [id]: true as const };
    set({ coachSeen });
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(COACH_KEY, JSON.stringify(coachSeen)); } catch { /* not remembered */ }
  },
  reset: () => { history.clear(); set({ ...DEFAULTS, historyRev: 0 }); },
}));
