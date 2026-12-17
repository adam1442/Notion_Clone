import { create } from 'zustand';
import { LineRing } from '../dotnet/taskRunner';
import type { BuildSummary } from './msbuildParser';

export type BuildStatus = 'idle' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export const EMPTY_SUMMARY: BuildSummary = { diagnostics: [], projects: [], errorCount: 0, warningCount: 0 };

export interface BuildState {
  status: BuildStatus;
  title: string;
  commandLine: string;
  startedAt?: number;
  endedAt?: number;
  summary: BuildSummary;
  /** Bumped when raw output changed (the ring lives outside the store). */
  rawVersion: number;
  showErrors: boolean;
  showWarnings: boolean;
  showMessages: boolean;
  /** Last request, for “Rebuild” / re-run. */
  lastRequest?: { kind: string; scope: string; target: string; title: string };
  /** Cursor for F8 / Shift+F8 navigation (index into the navigable issue list). */
  cursor: number;
}

export const useBuild = create<BuildState>(() => ({
  status: 'idle',
  title: '',
  commandLine: '',
  summary: EMPTY_SUMMARY,
  rawVersion: 0,
  showErrors: true,
  showWarnings: true,
  showMessages: false,
  cursor: -1,
}));

let raw = new LineRing(20000);

/** Raw output of the current/last build (bounded ring buffer). */
export const getBuildRaw = (): LineRing => raw;
export const resetBuildRaw = (max: number): LineRing => (raw = new LineRing(max));
