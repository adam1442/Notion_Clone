import { create } from 'zustand';
import type { SnapshotInfo } from '../host/protocol';
import type { QuickFilter } from './memLogic';

export type MemTab = 'types' | 'diff' | 'dominators' | 'leak';
export type TypeSort = 'bytes' | 'count' | 'name';

export interface Taking { phase: string | null; percent: number | null; objects: number }
export interface TypeTarget { snapshotId: string; typeId: number; type: string }

export interface MemState {
  snapshots: SnapshotInfo[];
  loaded: boolean;
  /** Bumps whenever the snapshot list changes: every query refetches. */
  revision: number;
  /** The snapshot shown in Types / Retained size. */
  viewId: string | null;
  a: string | null;
  b: string | null;
  tab: MemTab;
  myCode: boolean;
  namespace: string;
  minCount: number;
  search: string;
  sort: TypeSort;
  quick: QuickFilter;
  collectFirst: boolean;
  taking: Taking | null;
  takeError: string | null;
  /** Side panel: sample objects of a type. */
  instances: TypeTarget | null;
  /** Side panel: retention path (of the whole type, or of one object). */
  why: (TypeTarget & { address?: string }) | null;
  set(p: Partial<MemState>): void;
  setSnapshots(list: SnapshotInfo[]): void;
  reset(): void;
}

const INITIAL = {
  snapshots: [] as SnapshotInfo[], loaded: false, revision: 0, viewId: null, a: null, b: null, tab: 'types' as MemTab, myCode: false, namespace: '', minCount: 0, search: '',
  sort: 'bytes' as TypeSort, quick: 'none' as QuickFilter, collectFirst: true, taking: null, takeError: null, instances: null, why: null,
};

/** Newest first, like the list in the UI. */
const byTime = (a: SnapshotInfo, b: SnapshotInfo): number => b.takenUtc.localeCompare(a.takenUtc);

export const useMem = create<MemState>((set, get) => ({
  ...INITIAL,
  set: (p) => set(p),
  setSnapshots: (list) => {
    const snapshots = [...list].sort(byTime);
    const has = (id: string | null): id is string => id !== null && snapshots.some((s) => s.snapshotId === id);
    const s = get();
    const viewId = has(s.viewId) ? s.viewId : snapshots[0]?.snapshotId ?? null;
    let a = has(s.a) ? s.a : null;
    let b = has(s.b) ? s.b : null;
    // Default comparison: the two newest, older = A.
    if ((!a || !b) && snapshots.length >= 2) { b = b ?? snapshots[0]!.snapshotId; a = a ?? snapshots.find((x) => x.snapshotId !== b)!.snapshotId; }
    const drop = (t: TypeTarget | null): TypeTarget | null => (t && has(t.snapshotId) ? t : null);
    set({ snapshots, loaded: true, revision: s.revision + 1, viewId, a, b, instances: drop(s.instances), why: drop(s.why) as MemState['why'] });
  },
  reset: () => set({ ...INITIAL }),
}));

export const snapshotName = (s: SnapshotInfo): string => s.name || `Snapshot ${s.snapshotId.slice(0, 6)}`;
