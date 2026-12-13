import type { Editor } from '@tiptap/react';
import { useEffect, useState } from 'react';

/**
 * Viewport rectangle of the current selection, or of the caret when collapsed. Multi-line
 * selections use the DOM range so the box spans the real text, not just the two end points.
 */
export function selectionRect(editor: Editor): DOMRect | null {
  try {
    const { from, to, empty } = editor.state.selection;
    if (!empty) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) return rect;
      }
    }
    const a = editor.view.coordsAtPos(from);
    const b = editor.view.coordsAtPos(to);
    const left = Math.min(a.left, b.left);
    const top = Math.min(a.top, b.top);
    return new DOMRect(
      left,
      top,
      Math.max(a.right, b.right) - left,
      Math.max(a.bottom, b.bottom) - top,
    );
  } catch {
    return null;
  }
}

/** Re-measures `measure()` on editor transactions, scrolling and resizing while `active`. */
export function useLiveRect(
  editor: Editor,
  active: boolean,
  measure: () => DOMRect | null,
): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!active) {
      setRect(null);
      return;
    }
    let frame = 0;
    const update = (): void => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setRect(measure()));
    };
    update();
    editor.on('transaction', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      editor.off('transaction', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [editor, active, measure]);
  return rect;
}

export interface Placement {
  top: number;
  left: number;
}

/**
 * Places a box of `size` next to `anchor`, preferring above/below, clamped to the viewport.
 * The result is in physical viewport pixels (it feeds `position: fixed` left/top).
 */
export function place(
  anchor: DOMRect,
  size: { width: number; height: number },
  prefer: 'above' | 'below',
  align: 'center' | 'start-ltr' = 'center',
): Placement {
  const margin = 8;
  const gap = 8;
  const above = anchor.top - size.height - gap;
  const below = anchor.bottom + gap;
  const fitsAbove = above >= margin;
  const fitsBelow = below + size.height <= window.innerHeight - margin;
  const top = prefer === 'above' ? (fitsAbove ? above : below) : fitsBelow ? below : above;
  const preferred =
    align === 'center' ? anchor.left + anchor.width / 2 - size.width / 2 : anchor.left;
  const left = Math.min(
    Math.max(margin, preferred),
    Math.max(margin, window.innerWidth - size.width - margin),
  );
  return { top: Math.max(margin, top), left };
}
