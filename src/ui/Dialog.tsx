import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { UiIcon } from './icons/UiIcon';
import { useOverlayDoc } from './overlayDoc';

export interface DialogButton {
  id: string;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onClick(): void;
}

export interface DialogProps {
  open: boolean;
  title: string;
  onClose(): void;
  buttons?: DialogButton[];
  width?: number;
  children: ReactNode;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Modal dialog: focus trap, Esc closes, Enter triggers the primary button, focus returns on close. */
export function Dialog({ open, title, onClose, buttons = [], width = 440, children }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const doc = useOverlayDoc((s) => s.doc);
  const primary = buttons.find((b) => b.primary && !b.disabled);

  useEffect(() => {
    if (!open) return;
    const prev = doc.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('input, textarea') ?? el?.querySelector<HTMLElement>('.btn-primary') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el)?.focus();
    return () => prev?.focus();
  }, [open, doc]);

  if (!open) return null;

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter' && primary && !e.defaultPrevented) {
      const t = e.target as HTMLElement;
      if (t.tagName !== 'TEXTAREA' && t.tagName !== 'BUTTON') {
        e.preventDefault();
        primary.onClick();
      }
    } else if (e.key === 'Tab') {
      const nodes = Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      if (nodes.length === 0) return;
      const firstEl = nodes[0];
      const lastEl = nodes[nodes.length - 1];
      if (e.shiftKey && ref.current?.ownerDocument.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && ref.current?.ownerDocument.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    }
  };

  return createPortal(
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={{ width }} onKeyDown={onKeyDown}>
        <div className="dialog-head">
          <h2 id={titleId} className="dialog-title">{title}</h2>
          <button type="button" className="ibtn ibtn-sm" aria-label="Close" data-tooltip="Close" onClick={onClose}><UiIcon name="close" size={16} /></button>
        </div>
        <div className="dialog-body">{children}</div>
        {buttons.length > 0 && (
          <div className="dialog-footer">
            {buttons.map((b) => (
              <Button key={b.id} variant={b.primary ? 'primary' : 'default'} disabled={b.disabled} onClick={b.onClick}>
                {b.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>,
    doc.body,
  );
}
