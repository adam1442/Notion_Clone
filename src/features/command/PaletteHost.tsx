import { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from '@/features/system/ErrorBoundary';
import { useUiStore } from '@/store/uiStore';

/** The palette (cmdk + search client) is a separate chunk, fetched the first time it is opened. */
const CommandPalette = lazy(() => import('./CommandPalette'));
const DataDialog = lazy(() => import('@/features/io/DataDialog'));

function useEverOpened(open: boolean): boolean {
  const [seen, setSeen] = useState(open);
  useEffect(() => {
    if (open) setSeen(true);
  }, [open]);
  return seen;
}

export function PaletteHost() {
  const searchOpen = useUiStore((s) => s.searchOpen);
  const dataOpen = useUiStore((s) => s.dataOpen);
  const paletteSeen = useEverOpened(searchOpen);
  const dataSeen = useEverOpened(dataOpen);
  return (
    <>
      {paletteSeen ? (
        <ErrorBoundary area="palette">
          <Suspense fallback={null}>
            <CommandPalette />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      {dataSeen ? (
        <ErrorBoundary area="data">
          <Suspense fallback={null}>
            <DataDialog />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </>
  );
}
