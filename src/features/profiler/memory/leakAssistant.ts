/** The guided leak flow as a pure reducer: 1 snapshot A → 2 do the thing → 3 snapshot B → 4 results (→ optional snapshot C). */
import type { HeapFinding, LeakCandidate, SnapshotInfo } from '../host/protocol';

export type LeakStep = 'takeA' | 'act' | 'takeB' | 'results';
export type LeakBusy = 'a' | 'b' | 'c' | 'analyzing' | null;

export interface LeakState {
  step: LeakStep;
  busy: LeakBusy;
  a: SnapshotInfo | null;
  b: SnapshotInfo | null;
  /** Optional third snapshot for more confidence. */
  c: SnapshotInfo | null;
  candidates: LeakCandidate[];
  findings: HeapFinding[];
  partial: boolean;
  notes: string[];
  error: string | null;
}

export type LeakEvent =
  | { type: 'take'; which: 'a' | 'b' | 'c' }
  | { type: 'taken'; which: 'a' | 'b' | 'c'; snapshot: SnapshotInfo }
  | { type: 'failed'; error: string }
  | { type: 'cancel' }
  | { type: 'done-acting' }
  | { type: 'analyzed'; candidates: LeakCandidate[]; findings: HeapFinding[]; partial: boolean; notes: string[] }
  | { type: 'back' }
  | { type: 'reset' };

export const initialLeak: LeakState = { step: 'takeA', busy: null, a: null, b: null, c: null, candidates: [], findings: [], partial: false, notes: [], error: null };

export function leakReducer(s: LeakState, e: LeakEvent): LeakState {
  switch (e.type) {
    case 'take':
      if (s.busy) return s;
      if (e.which === 'a' && s.step !== 'takeA') return s;
      if (e.which === 'b' && s.step !== 'takeB') return s;
      if (e.which === 'c' && s.step !== 'results') return s;
      return { ...s, busy: e.which, error: null };
    case 'taken':
      if (s.busy !== e.which) return s;
      if (e.which === 'a') return { ...s, busy: null, a: e.snapshot, step: 'act', error: null };
      if (e.which === 'b') return { ...s, busy: 'analyzing', b: e.snapshot, step: 'results', error: null };
      return { ...s, busy: 'analyzing', c: e.snapshot, error: null };
    case 'failed':
      // A failed snapshot stays on its step so the user can retry; a failed analysis keeps the snapshots.
      return { ...s, busy: null, error: e.error };
    case 'cancel':
      return s.busy ? { ...s, busy: null, error: null } : s;
    case 'done-acting':
      return s.step === 'act' && s.a ? { ...s, step: 'takeB', error: null } : s;
    case 'analyzed':
      if (s.step !== 'results') return s;
      return { ...s, busy: null, candidates: e.candidates, findings: e.findings, partial: e.partial, notes: e.notes, error: null };
    case 'back':
      if (s.busy) return s;
      return s.step === 'takeB' ? { ...s, step: 'act', error: null } : s.step === 'act' ? { ...initialLeak } : s.step === 'results' ? { ...s, step: 'takeB', b: null, c: null, candidates: [], findings: [], error: null } : s;
    case 'reset':
      return { ...initialLeak };
  }
}

/** Snapshot ids for `heap.leakCandidates`, oldest first. */
export const leakIds = (s: LeakState): string[] => [s.a, s.b, s.c].filter((x): x is SnapshotInfo => x !== null).map((x) => x.snapshotId);
export const stepNumber = (s: LeakStep): number => ({ takeA: 1, act: 2, takeB: 3, results: 4 })[s];
