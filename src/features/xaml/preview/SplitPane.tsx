import { useEffect, useRef } from 'react';
import { normalizeKey } from '@/platform/path';
import { PreviewView } from './PreviewView';
import { useSplitPreview } from './split';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Preview pane of ONE editor tab (bound to `path`; its session is independent of every other file's). Layout per file:
 *  split/side = docked right, split/stacked = docked bottom, design = covers the editor body (Monaco is hidden, not disposed).
 */
export default function SplitPane({ path }: { path: string }) {
  const layout = useSplitPreview((s) => s.byKey[normalizeKey(path)]);
  const mode = layout?.mode ?? 'split';
  const orient = layout?.orient ?? 'side';
  const width = layout?.width ?? 460;
  const height = layout?.height ?? 320;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = root.current?.parentElement?.querySelector<HTMLElement>(':scope > .kk-monaco');
    if (!host) return undefined;
    const prev = { right: host.style.right, bottom: host.style.bottom, display: host.style.display };
    if (mode === 'design') host.style.display = 'none';
    else if (orient === 'side') host.style.right = `${width}px`;
    else host.style.bottom = `${height}px`;
    return () => { host.style.right = prev.right; host.style.bottom = prev.bottom; host.style.display = prev.display; };
  }, [mode, orient, width, height, path]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    const w0 = width;
    const h0 = height;
    const move = (ev: PointerEvent): void => {
      if (orient === 'side') useSplitPreview.getState().setSize(path, { width: clamp(w0 + sx - ev.clientX, 280, 900) });
      else useSplitPreview.getState().setSize(path, { height: clamp(h0 + sy - ev.clientY, 120, 700) });
    };
    const up = (): void => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

  const style = mode === 'design' ? undefined : orient === 'side' ? { width } : { height };
  return (
    <div ref={root} className="xp-split" data-mode={mode} data-orient={orient} style={style}>
      {mode !== 'design' && <div className="xp-split-grip" onPointerDown={startDrag} role="separator" aria-orientation={orient === 'side' ? 'vertical' : 'horizontal'} aria-label="Resize preview" />}
      <div className="xp-split-body"><PreviewView path={path} role="split" compact /></div>
    </div>
  );
}
