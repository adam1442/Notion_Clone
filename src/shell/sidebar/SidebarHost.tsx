import { lazy, Suspense } from 'react';
import { useBoot } from '@/app/bootState';
import { useLayout } from '@/state/layout.store';

const MigrationDialog = lazy(() => import('./MigrationDialog'));

/** Mounted once in App. Renders nothing (and loads nothing) unless the first-run migration is pending. */
export function SidebarHost() {
  const pending = useLayout((s) => s.sidebar.pending);
  const ready = useBoot((s) => s.ready);
  if (!pending || !ready) return null;
  return <Suspense fallback={null}><MigrationDialog /></Suspense>;
}
