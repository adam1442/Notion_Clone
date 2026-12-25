import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface PopupProps {
  open: boolean;
  anchor: HTMLElement | null;
  onClose(): void;
  placement?: 'bottom-start' | 'bottom-end' | 'top-start' | 'right-start';
  matchWidth?: boolean;
  className?: string;
  children: ReactNode;
}

/** Anchored popover. Closes on outside pointerdown (clicks on the anchor are left to the anchor) and Esc. */
export function Popup({ open, anchor, onClose, placement = 'bottom-start', matchWidth, className, children }: PopupProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const view = anchor?.ownerDocument.defaultView ?? window;
    const el = ref.current;
    if (!open || !el || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = placement === 'bottom-end' ? r.right - w : placement === 'right-start' ? r.right + 4 : r.left;
    let top = placement === 'top-start' ? r.top - h - 4 : placement === 'right-start' ? r.top : r.bottom + 4;
    if (top + h > view.innerHeight - 4) top = Math.max(4, r.top - h - 4);
    left = Math.max(4, Math.min(left, view.innerWidth - w - 4));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    if (matchWidth) el.style.minWidth = `${r.width}px`;
    el.style.visibility = 'visible';
  }, [open, anchor, placement, matchWidth]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent): void => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchor?.focus();
      }
    };
    const doc = anchor?.ownerDocument ?? document;
    const view = doc.defaultView ?? window;
    doc.addEventListener('pointerdown', down, true);
    doc.addEventListener('keydown', key, true);
    view.addEventListener('blur', onClose);
    return () => {
      doc.removeEventListener('pointerdown', down, true);
      doc.removeEventListener('keydown', key, true);
      view.removeEventListener('blur', onClose);
    };
  }, [open, anchor, onClose]);

  if (!open) return null;
  return createPortal(
    <div ref={ref} className={`popup${className ? ` ${className}` : ''}`} style={{ visibility: 'hidden' }}>
      {children}
    </div>,
    anchor?.ownerDocument.body ?? document.body,
  );
}
