import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { EditorService } from '@/features/editor/service/EditorService';
import { FileIcon } from '@/ui/icons/FileIcon';
import { basename } from '@/platform/path';
import { closePopup } from './popupStore';

/** Ctrl+Tab switcher (MRU list from the editor service). Hold Ctrl and press Tab to cycle; releasing Ctrl opens the selection. */
export const useSwitcher = create<{ index: number }>(() => ({ index: 1 }));
export const cycleSwitcher = (d: number, count: number): void =>
  useSwitcher.setState((s) => ({ index: count ? (s.index + d + count) % count : 0 }));

/**
 * The popup mounts lazily, so Ctrl can be released before its keyup listener exists. `armSwitcher()` is called by the
 * action (synchronously, before the popup opens) and remembers an early release; the popup consumes it on mount.
 */
let earlyRelease = false;
let disarm: (() => void) | null = null;
export function armSwitcher(): void {
  disarm?.();
  earlyRelease = false;
  const up = (e: KeyboardEvent): void => { if (e.key === 'Control' || e.key === 'Meta') { earlyRelease = true; stop(); } };
  const stop = (): void => { window.removeEventListener('keyup', up, true); clearTimeout(timer); disarm = null; };
  const timer = setTimeout(stop, 1500);
  window.addEventListener('keyup', up, true);
  disarm = stop;
}
/** True once when Ctrl was released before the popup finished mounting. */
export function consumeEarlyRelease(): boolean { const r = earlyRelease; earlyRelease = false; disarm?.(); return r; }

export default function Switcher({ reverse }: { reverse: boolean }) {
  const [items] = useState(() => EditorService.getMruList());
  const index = useSwitcher((s) => s.index);
  useEffect(() => useSwitcher.setState({ index: items.length > 1 ? (reverse ? items.length - 1 : 1) : 0 }), [items, reverse]);
  useEffect(() => {
    if (consumeEarlyRelease()) {
      const p = items[useSwitcher.getState().index];
      closePopup();
      if (p) void EditorService.openFile(p);
      return;
    }
    const up = (e: KeyboardEvent): void => {
      if (e.key !== 'Control' && e.key !== 'Meta') return;
      const p = items[useSwitcher.getState().index];
      closePopup();
      if (p) void EditorService.openFile(p);
    };
    const down = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); closePopup(); }
      else if (e.key === 'ArrowDown') cycleSwitcher(1, items.length);
      else if (e.key === 'ArrowUp') cycleSwitcher(-1, items.length);
    };
    window.addEventListener('keyup', up, true);
    window.addEventListener('keydown', down, true);
    return () => { window.removeEventListener('keyup', up, true); window.removeEventListener('keydown', down, true); };
  }, [items]);
  return createPortal(
    <div className="se-backdrop" onMouseDown={closePopup}>
      <div className="se sw" role="dialog" aria-label="Switcher" onMouseDown={(e) => e.stopPropagation()}>
        <div className="se-head"><span className="lp-title">Recent Files</span></div>
        <div className="sw-list">
          {items.length === 0 ? <div className="se-empty">No open files</div> : items.map((p, i) => (
            <div key={p} className={`se-row sw-row${i === index ? ' on' : ''}`} onMouseDown={(e) => { e.preventDefault(); closePopup(); void EditorService.openFile(p); }}>
              <FileIcon name={p} /><span className="se-title">{basename(p)}</span><span className="se-detail">{EditorService.relativePath(p)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
