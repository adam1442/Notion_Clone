import { lazy, Suspense, useEffect } from 'react';
import { normalizeKey } from '@/platform/path';
import { hydrateLayout, useSplitPreview } from './split';
import { LayoutSwitch } from './LayoutSwitch';

const Pane = lazy(() => import('./SplitPane'));

/**
 * Rendered by every editor group (like the resx overlay): for a `.xaml` tab it shows the `Code | Split | Design` switch (three tiny buttons)
 * and, when the file's layout is Split/Design, the preview pane bound to THAT file. Costs two selectors for any other tab.
 */
export function PreviewSplit({ path }: { path: string | null }) {
  const isXaml = !!path && /\.xaml$/i.test(path);
  const mode = useSplitPreview((s) => (path && isXaml ? (s.byKey[normalizeKey(path)]?.mode ?? 'code') : 'code'));
  useEffect(() => {
    if (path && isXaml) void hydrateLayout(path);
  }, [path, isXaml]);
  if (!path || !isXaml) return null;
  return (
    <>
      <LayoutSwitch path={path} mode={mode} />
      {mode !== 'code' && (
        <Suspense fallback={null}>
          <Pane key={normalizeKey(path)} path={path} />
        </Suspense>
      )}
    </>
  );
}
