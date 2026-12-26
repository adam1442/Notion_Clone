import { useMemo } from 'react';
import { useBuild } from '../build/buildStore';
import { useDiagnostics } from '../lsp/stores/diagnosticsStore';
import { problemsFiles, useDiagView } from '../diagnostics/view';
import { useSetting } from '../settings/api';
import { flattenExtraProblems, useExtraProblems } from './extra';
import { countProblems, mergeProblems, type Problem } from './model';

/** Merged LSP + build + in-process analyser problems (recomputed only when either source changed). */
export function useProblems(): Problem[] {
  const files = useDiagnostics((s) => s.files);
  const diags = useBuild((s) => s.summary.diagnostics);
  const extraOwners = useExtraProblems((s) => s.owners);
  const viewVersion = useDiagView((s) => s.version);
  // Raw diagnostics unless “Problems window uses editor filters” (or hints are hidden) is on.
  return useMemo(() => mergeProblems(problemsFiles(Object.values(files)), diags, flattenExtraProblems(extraOwners)), [files, diags, extraOwners, viewVersion]);
}

export function useProblemCounts(): { errors: number; warnings: number; infos: number } {
  const list = useProblems();
  // Profiler findings are advice: they only count in the status bar when the user opted in.
  const withProfiler = useSetting<boolean>('profiler.problems.countInStatusBar') === true;
  return useMemo(() => countProblems(withProfiler ? list : list.filter((p) => p.source !== 'profiler')), [list, withProfiler]);
}
