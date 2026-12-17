import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';
import type { MsbuildIssue } from './msbuildDiag';

export type GenPhase = 'idle' | 'restoring' | 'generating' | 'notifying' | 'verifying' | 'failed';

export interface GenSummary {
  at: number;
  reason: string;
  ok: boolean;
  strategy?: string;
  verified: boolean;
  serverPickedUp: boolean | null;
  escalation: string[];
  message: string;
  durationMs: number;
  /** Markup-compiler / MSBuild problems found in the command output (root cause of a failed generation). */
  issues?: MsbuildIssue[];
  /** The failure comes from the XAML itself: automatic retries are pointless until the file changes. */
  blockedByXaml?: boolean;
}

interface GenState {
  phase: GenPhase;
  message?: string;
  project?: string;
  last: Record<string, GenSummary>;
  /** Last generated-file inspection per project: `ok` = every x:Class XAML has fresh files containing all names. */
  inspections: Record<string, { at: number; ok: boolean }>;
  /** Suppressed (false) diagnostics per code-behind file, normalized path. */
  suppressed: Record<string, number>;
  /** Output lines of the last run (bounded). */
  output: string[];
}

export const useGenStatus = create<GenState>(() => ({ phase: 'idle', last: {}, inspections: {}, suppressed: {}, output: [] }));

export const genStatus = {
  phase: (phase: GenPhase, message?: string, project?: string): void => useGenStatus.setState({ phase, message, project }),
  result(project: string, s: GenSummary): void {
    useGenStatus.setState((st) => ({ last: { ...st.last, [project]: s } }));
  },
  inspection(project: string, ok: boolean): void {
    useGenStatus.setState((st) => ({ inspections: { ...st.inspections, [project]: { at: Date.now(), ok } } }));
  },
  suppressed(path: string, n: number): void {
    const k = normalizeKey(path);
    const cur = useGenStatus.getState().suppressed;
    if ((cur[k] ?? 0) === n) return;
    const next = { ...cur };
    if (n === 0) delete next[k];
    else next[k] = n;
    useGenStatus.setState({ suppressed: next });
  },
  output(lines: string[]): void {
    useGenStatus.setState({ output: lines.slice(-400) });
  },
};

export const suppressedCount = (path: string): number => useGenStatus.getState().suppressed[normalizeKey(path)] ?? 0;
export const totalSuppressed = (): number => Object.values(useGenStatus.getState().suppressed).reduce((a, b) => a + b, 0);

/**
 * The server “knows” the generated members when the generated files of the project are fresh and complete, nothing of this file
 * is being suppressed any more and the server is ready. Until then the editor fallback (completion/hover) stays active.
 */
export function isServerAware(csPath: string, projectPath: string, serverReady: boolean): boolean {
  const st = useGenStatus.getState();
  return serverReady && st.inspections[normalizeKey(projectPath)]?.ok === true && (st.suppressed[normalizeKey(csPath)] ?? 0) === 0;
}
