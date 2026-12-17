import { lazy, Suspense } from 'react';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { DataTipHost } from './DataTipHost';
import { DebugToolbar } from './DebugToolbar';
import { useDebugUi } from './uiStore';

const EvaluateDialog = lazy(() => import('./EvaluateDialog'));
const BreakpointsDialog = lazy(() => import('./BreakpointsDialog'));
const EditBreakpointDialog = lazy(() => import('./EditBreakpointDialog'));
const AttachDialog = lazy(() => import('./AttachDialog'));

/** Mounted once in App: data tips, the floating toolbar and the lazily loaded debugger dialogs. */
export function DebugHost() {
  const evalOpen = useDebugUi((s) => s.evalOpen); const bpOpen = useDebugUi((s) => s.bpOpen); const editId = useDebugUi((s) => s.editBpId); const attach = useDebugUi((s) => s.attachOpen);
  return (
    <ErrorBoundary label="Debugger UI" compact>
      <DataTipHost /><DebugToolbar />
      <Suspense fallback={null}>
        {evalOpen && <EvaluateDialog />}{bpOpen && <BreakpointsDialog />}{editId && <EditBreakpointDialog />}{attach && <AttachDialog />}
      </Suspense>
    </ErrorBoundary>
  );
}
