import { create } from 'zustand';
import type { CleanupRequest } from '@/features/cleanup/types';
import type { RecoveryItem } from '@/features/recovery/types';

export interface HistoryTarget {
  path: string;
  /** 1-based inclusive range of the current document when showing “history for selection”. */
  selection?: { from: number; to: number };
}

interface SafetyUi {
  history: HistoryTarget | null;
  /** Folder (or null = workspace) for Recent Changes / Recover Deleted. */
  recent: { folder: string | null; mode: 'recent' | 'deleted' } | null;
  recovery: RecoveryItem[] | null;
  cleanup: CleanupRequest | null;
}

export const useSafetyUi = create<SafetyUi>(() => ({ history: null, recent: null, recovery: null, cleanup: null }));

export const openHistory = (t: HistoryTarget): void => useSafetyUi.setState({ history: t });
export const openRecent = (folder: string | null, mode: 'recent' | 'deleted' = 'recent'): void => useSafetyUi.setState({ recent: { folder, mode } });
export const closeSafetyDialog = (k: keyof SafetyUi): void => useSafetyUi.setState({ [k]: null } as Partial<SafetyUi>);
