import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@/ui/IconButton';
import { Checkbox } from '@/ui/Checkbox';
import { useDiffs } from '../service/diffStore';
import { DiffView, type DiffApi } from './DiffView';
import './diff.css';

/** Full-window diff viewer opened by `EditorService.openDiff(left, right, opts)`. Mounted once in App. */
export function DiffOverlay() {
  const req = useDiffs((s) => s.current);
  const close = useDiffs((s) => s.close);
  const api = useRef<DiffApi>(null);
  const [side, setSide] = useState(true);
  const [ws, setWs] = useState(false);

  useEffect(() => {
    if (!req) return;
    setSide(req.opts.sideBySide ?? true);
    setWs(req.opts.ignoreWhitespace ?? false);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [req, close]);

  if (!req) return null;
  return (
    <div className="kk-diff-overlay" role="dialog" aria-label={req.opts.title ?? 'Diff'}>
      <div className="kk-diff-panel">
        <div className="kk-diff-head">
          <span className="kk-diff-title" dir="auto">{req.opts.title ?? `Diff: ${req.right.path}`}</span>
          <span className="kk-diff-spacer" />
          <IconButton icon="back" title="Previous Difference" onClick={() => api.current?.prev()} />
          <IconButton icon="forward" title="Next Difference" onClick={() => api.current?.next()} />
          <IconButton icon="structure" title={side ? 'Switch to Inline View' : 'Switch to Side-by-Side View'} active={!side} onClick={() => setSide((v) => !v)} />
          <Checkbox checked={ws} onChange={setWs} label="Ignore whitespace" />
          <IconButton icon="close" title="Close (Esc)" onClick={close} />
        </div>
        <DiffView key={req.id} left={req.left} right={req.right} sideBySide={side} ignoreWhitespace={ws} apiRef={api} />
      </div>
    </div>
  );
}
