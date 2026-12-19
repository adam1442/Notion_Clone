import { Suspense, lazy, useEffect, useRef } from 'react';
import { useSetting } from '@/features/settings/api';
import { normalizeKey } from '@/platform/path';
import { isResxPath, useResxView } from './customEditor';

const ResxEditor = lazy(() => import('./ResxEditor'));

/**
 * Custom editor host for *.resx: rendered on top of the (still mounted) Monaco host of the editor group, so the
 * XML view is one toggle away and keeps its model, undo stack and view state. Cheap for every other file type.
 * While the grid is shown the Monaco container is made `inert`, so keystrokes can never edit the hidden XML buffer.
 */
export function ResxOverlay({ path }: { path: string | null }) {
  const grid = useSetting<boolean>('resx.useGridEditor');
  const xml = useResxView((s) => (path ? !!s.xml[normalizeKey(path)] : false));
  const box = useRef<HTMLDivElement>(null);
  const showGrid = isResxPath(path) && grid && !xml;

  useEffect(() => {
    if (!showGrid) return;
    const sib = box.current?.parentElement?.querySelector(':scope > .kk-monaco');
    sib?.setAttribute('inert', '');
    return () => sib?.removeAttribute('inert');
  }, [showGrid, path]);

  if (!isResxPath(path)) return null;
  if (!showGrid) {
    return grid ? (
      <button className="btn rx-chip" onClick={() => useResxView.getState().setXml(path, false)} title="Back to the grid editor">Grid view</button>
    ) : null;
  }
  return (
    <div ref={box} className="rx-overlay">
      <Suspense fallback={<div style={{ padding: 16 }}>Loading resource editor…</div>}>
        <ResxEditor key={normalizeKey(path)} path={path} />
      </Suspense>
    </div>
  );
}
