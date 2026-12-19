import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';
import type { Problem } from './model';

/**
 * Problems produced by in-process analysers that are not language servers (the .csproj analyser, scratch-file builds).
 * They live beside the LSP `DiagnosticsStore` on purpose: that store feeds Monaco markers through the LSP adapter, and these
 * producers already publish their own markers through `markerPipeline` (pushing them there too would draw every squiggle twice).
 * Keyed by `owner` → `normalizeKey(path)` so one producer can replace one file's list without touching the others.
 */
interface ExtraState { owners: Record<string, Record<string, Problem[]>>; version: number }

export const useExtraProblems = create<ExtraState>(() => ({ owners: {}, version: 0 }));

/** Replaces the problems `owner` reports for `path` (an empty list removes the entry). */
export function setExtraProblems(owner: string, path: string, problems: readonly Problem[]): void {
  const key = normalizeKey(path);
  const s = useExtraProblems.getState();
  const mine = s.owners[owner] ?? {};
  if (problems.length === 0 && !mine[key]) return;
  const next = { ...mine };
  if (problems.length === 0) delete next[key];
  else next[key] = [...problems];
  useExtraProblems.setState({ owners: { ...s.owners, [owner]: next }, version: s.version + 1 });
}

/** Drops everything `owner` reported. */
export function clearExtraProblems(owner: string): void {
  const s = useExtraProblems.getState();
  if (!s.owners[owner]) return;
  const owners = { ...s.owners };
  delete owners[owner];
  useExtraProblems.setState({ owners, version: s.version + 1 });
}

export function flattenExtraProblems(owners: ExtraState['owners']): Problem[] {
  const out: Problem[] = [];
  for (const byFile of Object.values(owners)) for (const list of Object.values(byFile)) out.push(...list);
  return out;
}
