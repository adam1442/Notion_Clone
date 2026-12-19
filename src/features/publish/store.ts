import { create } from 'zustand';
import { platform } from '@/app/services';
import { LineRing } from '@/features/dotnet/taskRunner';
import { EMPTY_SUMMARY } from '@/features/build/buildStore';
import type { BuildSummary } from '@/features/build/msbuildParser';
import type { FolderSummary } from './summary';

export type PublishStatus = 'idle' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export interface PublishResult { outDir: string; summary: FolderSummary; zipPath?: string; zipBytes?: number; smoke?: string }
export interface HistoryEntry { at: number; ok: boolean; ms: number; files: number; bytes: number; rid: string; zipBytes?: number }

export interface PublishState {
  status: PublishStatus;
  projectPath: string;
  profileName: string;
  phase: string;
  phases: string[];
  startedAt: number;
  endedAt?: number;
  commandLine: string;
  rawVersion: number;
  build: BuildSummary;
  result: PublishResult | null;
  message: string;
  history: Record<string, HistoryEntry[]>;
}

export const usePublish = create<PublishState>(() => ({
  status: 'idle', projectPath: '', profileName: '', phase: '', phases: [], startedAt: 0, commandLine: '', rawVersion: 0, build: EMPTY_SUMMARY, result: null, message: '', history: {},
}));

/** Bounded ring of the publish log (never grows past `max` lines). */
export const publishLog = { ring: new LineRing(5000) };
export const resetPublishLog = (max: number): LineRing => (publishLog.ring = new LineRing(Math.max(500, max)));

const KEY = 'publish.history';
export const historyKey = (projectPath: string, profile: string): string => `${projectPath.toLowerCase()}|${profile}`;
let loaded = false;

export async function loadHistory(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const h = await platform().store.get<Record<string, HistoryEntry[]>>(KEY);
    if (h) usePublish.setState({ history: h });
  } catch { /* history is optional */ }
}

export async function pushHistory(key: string, e: HistoryEntry): Promise<void> {
  const cur = usePublish.getState().history;
  const list = [e, ...(cur[key] ?? [])].slice(0, 10);
  // Keep the store bounded: at most 40 profile keys.
  const keys = Object.keys(cur).filter((k) => k !== key).slice(-39);
  const next: Record<string, HistoryEntry[]> = Object.fromEntries(keys.map((k) => [k, cur[k]]));
  next[key] = list;
  usePublish.setState({ history: next });
  try { await platform().store.set(KEY, next); } catch { /* ignore */ }
}
