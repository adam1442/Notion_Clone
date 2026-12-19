import { useEffect, useRef } from 'react';
import { PreviewView } from './PreviewView';
import { patchPreview, usePreview } from './store';

/** Split Preview pane: docked on the right of the editor body; the Monaco host is narrowed while it is open. */
export default function SplitPane({ path }: { path: string }) {
  const width = usePreview((s) => s.splitWidth);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = root.current?.parentElement?.querySelector<HTMLElement>(':scope > .kk-monaco');
    if (!host) return undefined;
    const prev = host.style.right;
    host.style.right = `${width}px`;
    return () => { host.style.right = prev; };
  }, [width, path]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const start = width;
    const move = (ev: PointerEvent): void => patchPreview({ splitWidth: Math.min(900, Math.max(280, start + startX - ev.clientX)) });
    const up = (): void => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

  return (
    <div ref={root} className="xp-split" style={{ width }}>
      <div className="xp-split-grip" onPointerDown={startDrag} role="separator" aria-orientation="vertical" aria-label="Resize preview" />
      <div className="xp-split-body"><PreviewView compact /></div>
    </div>
  );
}
