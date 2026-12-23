import { useEffect, useState } from 'react';
import { EditorService } from '@/features/editor/service/EditorService';
import { basename } from '@/platform/path';
import { usePreviewPin } from './pin';
import { PreviewView } from './PreviewView';

const isXaml = (p: string | null | undefined): p is string => !!p && /\.xaml$/i.test(p);

/** “XAML Preview” tool window: follows the active .xaml editor, or is pinned to one file. Uses the same session objects as the split panes. */
export default function PreviewPanel() {
  const pinned = usePreviewPin((s) => s.pinned);
  const [active, setActive] = useState<string | null>(() => (isXaml(EditorService.activePath) ? EditorService.activePath : null));
  useEffect(() => {
    const sync = (): void => {
      const p = EditorService.activePath;
      if (isXaml(p)) setActive(p);
    };
    sync();
    return EditorService.onDidChangeActive(sync);
  }, []);
  useEffect(() => EditorService.onDidClose(() => {
    const p = usePreviewPin.getState().pinned;
    if (p && !EditorService.getDocument(p)) usePreviewPin.getState().unpin();
  }), []);
  const path = pinned ?? active;
  return (
    <div className="xp">
      <div className="xp-pin">
        <span>{pinned ? 'Pinned to' : 'Following the active editor'}</span>
        {path && <strong title={path}>{basename(path)}</strong>}
        <span style={{ flex: 1 }} />
        {pinned ? <button className="btn" onClick={() => usePreviewPin.getState().unpin()} title="Show whatever XAML file is active in the editor">Follow active editor</button>
          : path && <button className="btn" onClick={() => usePreviewPin.getState().pin(path)} title="Keep showing this file while you edit other files">Pin to this file</button>}
      </div>
      <PreviewView path={path} role="tool" />
    </div>
  );
}
