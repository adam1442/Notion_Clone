import { lazy, Suspense } from 'react';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { useSettingsDialog } from './dialogStore';

const SettingsDialog = lazy(() => import('./SettingsDialog'));

/** Mounted once in App; the dialog chunk is only fetched when the dialog opens. */
export function SettingsHost() {
  const open = useSettingsDialog((s) => s.open);
  if (!open) return null;
  return (
    <ErrorBoundary label="Settings" onReset={() => useSettingsDialog.getState().close()}>
      <Suspense fallback={null}><SettingsDialog /></Suspense>
    </ErrorBoundary>
  );
}
