import { lazy, Suspense } from 'react';
import { normalizeKey } from '@/platform/path';
import { useSplitPreview } from './split';

const Pane = lazy(() => import('./SplitPane'));

/** Rendered by every editor group (like the resx overlay): costs one selector until “Split Preview” is switched on for the active XAML tab. */
export function PreviewSplit({ path }: { path: string | null }) {
  const on = useSplitPreview((s) => (path ? !!s.paths[normalizeKey(path)] : false));
  if (!on || !path || !/\.xaml$/i.test(path)) return null;
  return (
    <Suspense fallback={null}>
      <Pane path={path} />
    </Suspense>
  );
}
