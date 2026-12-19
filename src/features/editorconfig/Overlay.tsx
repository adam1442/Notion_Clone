import { Suspense, lazy, useEffect, useRef } from 'react';
import { useSetting } from '@/features/settings/api';
import { normalizeKey } from '@/platform/path';
import { isEditorConfigPath, useEcView } from './ecStore';
import './editorconfig.css';

const EditorConfigEditor = lazy(() => import('./EditorConfigEditor'));

/**
 * Visual/Raw host for `.editorconfig`, rendered on top of the (still mounted) Monaco host – same pattern as the resx grid.
 * Raw is the normal editor; the visual editor is opt-in per file (or by the `editorconfig.openInVisual` setting).
 * Cheap for every other file type: one regex test.
 */
export function EditorConfigOverlay({ path }: { path: string | null }) {
  const byDefault = useSetting<boolean>('editorconfig.openInVisual');
  const chosen = useEcView((s) => (path ? s.visual[normalizeKey(path)] : undefined));
  const box = useRef<HTMLDivElement>(null);
  const visual = isEditorConfigPath(path) && (chosen ?? byDefault);

  useEffect(() => {
    if (!visual) return;
    const sib = box.current?.parentElement?.querySelector(':scope > .kk-monaco');
    sib?.setAttribute('inert', '');
    return () => sib?.removeAttribute('inert');
  }, [visual, path]);

  if (!isEditorConfigPath(path)) return null;
  if (!visual) {
    return <button className="btn ec-chip-btn" onClick={() => useEcView.getState().set(path, true)} title="Edit this file with the visual .editorconfig editor">Visual editor</button>;
  }
  return (
    <div ref={box} className="ec-overlay">
      <Suspense fallback={<div style={{ padding: 16 }}>Loading .editorconfig editor…</div>}>
        <EditorConfigEditor key={normalizeKey(path)} path={path} />
      </Suspense>
    </div>
  );
}
