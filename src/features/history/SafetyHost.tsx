import { lazy, Suspense } from 'react';
import { closeSafetyDialog, useSafetyUi } from './uiStore';

const HistoryDialog = lazy(() => import('./HistoryDialog'));
const RecentDialog = lazy(() => import('./RecentDialog'));
const RecoveryDialog = lazy(() => import('@/features/recovery/RecoveryDialog'));
const CleanupDialog = lazy(() => import('@/features/cleanup/CleanupDialog'));

/** Mounted once in App. Renders nothing (and loads nothing) until one of the dialogs is requested. */
export function SafetyHost() {
  const history = useSafetyUi((s) => s.history);
  const recent = useSafetyUi((s) => s.recent);
  const recovery = useSafetyUi((s) => s.recovery);
  const cleanup = useSafetyUi((s) => s.cleanup);
  if (!history && !recent && !recovery && !cleanup) return null;
  return (
    <Suspense fallback={null}>
      {history && <HistoryDialog key={`${history.path}:${history.selection?.from ?? ''}`} target={history} onClose={() => closeSafetyDialog('history')} />}
      {recent && <RecentDialog key={`${recent.folder}:${recent.mode}`} folder={recent.folder} mode={recent.mode} onClose={() => closeSafetyDialog('recent')} />}
      {recovery && <RecoveryDialog items={recovery} onClose={() => closeSafetyDialog('recovery')} />}
      {cleanup && <CleanupDialog request={cleanup} onClose={() => closeSafetyDialog('cleanup')} />}
    </Suspense>
  );
}
