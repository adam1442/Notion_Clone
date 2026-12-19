import { create } from 'zustand';
import { platform } from '@/app/services';
import { normalizeKey } from '@/platform/path';
import type { PkgEntry } from './dotnetList';

export type CheckKind = 'packages' | 'outdated' | 'vulnerable' | 'deprecated';
export interface CheckResult { kind: CheckKind; at: number; entries: PkgEntry[]; problems: string[]; error?: string; target: string }

interface DepState {
  results: Partial<Record<CheckKind, CheckResult>>;
  running: CheckKind | null;
  log: string[];
  loaded: boolean;
  set(r: CheckResult): void;
  setRunning(k: CheckKind | null): void;
  addLog(line: string): void;
  clearLog(): void;
}

const MAX_ENTRIES = 4000;
const MAX_LOG = 200;
const keyOf = (solution: string): string => `dependencies:${normalizeKey(solution)}`;

export const useDeps = create<DepState>((set) => ({
  results: {},
  running: null,
  log: [],
  loaded: false,
  set: (r) => set((s) => ({ results: { ...s.results, [r.kind]: { ...r, entries: r.entries.slice(0, MAX_ENTRIES) } } })),
  setRunning: (running) => set({ running }),
  addLog: (line) => set((s) => ({ log: [...s.log, line].slice(-MAX_LOG) })),
  clearLog: () => set({ log: [] }),
}));

/** Cached results (with their timestamps) survive restarts; one record per solution, bounded. */
export async function loadCached(solution: string): Promise<void> {
  try {
    const saved = await platform().store.get<Partial<Record<CheckKind, CheckResult>>>(keyOf(solution));
    useDeps.setState({ results: saved ?? {}, loaded: true });
  } catch {
    useDeps.setState({ loaded: true });
  }
}

export async function saveCached(solution: string): Promise<void> {
  try { await platform().store.set(keyOf(solution), useDeps.getState().results); } catch { /* cache only */ }
}

export const ageText = (at: number): string => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;
};

export function countFor(results: DepState['results'], kind: CheckKind, project?: string): number {
  const r = results[kind];
  if (!r) return 0;
  const key = project ? normalizeKey(project) : '';
  const seen = new Set<string>();
  for (const e of r.entries) {
    if (kind === 'vulnerable' && !e.vulns.length) continue;
    if (kind === 'deprecated' && !e.deprecated) continue;
    if (kind === 'outdated' && !e.latest) continue;
    if (key && normalizeKey(e.project) !== key) continue;
    seen.add(`${normalizeKey(e.project)}|${e.id}|${e.resolved}`);
  }
  return seen.size;
}
