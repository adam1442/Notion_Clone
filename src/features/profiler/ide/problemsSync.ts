import { clearExtraProblems, setExtraProblems } from '@/features/problems/extra';
import { getSetting } from '@/features/settings/api';
import { findingsToProblems, type CriticalAs } from './overlayModel';
import { useOverlay } from './overlayStore';

export const PROBLEMS_OWNER = 'profiler';

/** Findings -> Problems window (source `Profiler`). Replaces everything this owner reported; empty when off, no data or the session was cleared. */
export function syncProblems(): void {
  const { data, ignored } = useOverlay.getState();
  clearExtraProblems(PROBLEMS_OWNER);
  if (!data || getSetting<boolean>('profiler.problems.show') === false) return;
  const sev = getSetting<string>('profiler.problems.criticalAs');
  const criticalAs: CriticalAs = sev === 'error' || sev === 'info' ? sev : 'warning';
  for (const [path, list] of findingsToProblems(data.files, { criticalAs, ignored })) setExtraProblems(PROBLEMS_OWNER, path, list);
}
