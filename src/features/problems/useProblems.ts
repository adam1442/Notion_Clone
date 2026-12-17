import { useMemo } from 'react';
import { useBuild } from '../build/buildStore';
import { useDiagnostics } from '../lsp/stores/diagnosticsStore';
import { problemsFiles, useDiagView } from '../diagnostics/view';
import { countProblems, mergeProblems, type Problem } from './model';

/** Merged LSP + build problems (recomputed only when either source changed). */
export function useProblems(): Problem[] {
  const files = useDiagnostics((s) => s.files);
  const diags = useBuild((s) => s.summary.diagnostics);
  const viewVersion = useDiagView((s) => s.version);
  // Raw diagnostics unless “Problems window uses editor filters” (or hints are hidden) is on.
  return useMemo(() => mergeProblems(problemsFiles(Object.values(files)), diags), [files, diags, viewVersion]);
}

export function useProblemCounts(): { errors: number; warnings: number; infos: number } {
  const list = useProblems();
  return useMemo(() => countProblems(list), [list]);
}
