import { useMemo } from 'react';
import { useBuild } from '../build/buildStore';
import { useDiagnostics } from '../lsp/stores/diagnosticsStore';
import { countProblems, mergeProblems, type Problem } from './model';

/** Merged LSP + build problems (recomputed only when either source changed). */
export function useProblems(): Problem[] {
  const files = useDiagnostics((s) => s.files);
  const diags = useBuild((s) => s.summary.diagnostics);
  return useMemo(() => mergeProblems(Object.values(files), diags), [files, diags]);
}

export function useProblemCounts(): { errors: number; warnings: number; infos: number } {
  const list = useProblems();
  return useMemo(() => countProblems(list), [list]);
}
