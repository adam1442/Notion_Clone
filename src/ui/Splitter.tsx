import { useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

export interface SplitterProps {
  /** `vertical` = a vertical bar that resizes a width; `horizontal` = a horizontal bar that resizes a height. */
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  onChange(value: number): void;
  /** Called once when a drag / double-click / key adjustment ends (persist here if you don't persist in onChange). */
  onCommit?(value: number): void;
  /** Set when growing the panel means moving the pointer toward the start (right/bottom-anchored panels). */
  invert?: boolean;
  snap?: number[];
  ariaLabel: string;
}

const SNAP_DISTANCE = 8;
const KEY_STEP = 10;

/** Invisible 6px hit area that highlights on hover. Pointer-capture based; rAF-throttled. */
export function Splitter({ orientation, value, min, max, defaultValue, onChange, onCommit, invert, snap, ariaLabel }: SplitterProps) {
  const drag = useRef<{ start: number; startValue: number; raf: number; last: number } | null>(null);
  const clamp = (v: number): number => Math.max(min, Math.min(max, v));

  const resolve = (raw: number): number => {
    const v = clamp(raw);
    const hit = snap?.find((s) => Math.abs(s - v) <= SNAP_DISTANCE);
    return hit === undefined ? v : hit;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: orientation === 'vertical' ? e.clientX : e.clientY, startValue: value, raf: 0, last: value };
    document.body.dataset.resizing = orientation;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d) return;
    const delta = (orientation === 'vertical' ? e.clientX : e.clientY) - d.start;
    d.last = resolve(d.startValue + (invert ? -delta : delta));
    if (d.raf === 0) {
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        onChange(d.last);
      });
    }
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (d.raf !== 0) cancelAnimationFrame(d.raf);
    delete document.body.dataset.resizing;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    onChange(d.last);
    onCommit?.(d.last);
  };

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    const grow = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    const shrink = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    const sign = (e.key === grow ? 1 : -1) * (invert ? -1 : 1);
    const next = clamp(value + sign * KEY_STEP);
    onChange(next);
    onCommit?.(next);
  };

  return (
    <div
      className="splitter"
      data-orientation={orientation}
      role="separator"
      aria-orientation={orientation}
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => {
        onChange(defaultValue);
        onCommit?.(defaultValue);
      }}
      onKeyDown={onKeyDown}
    />
  );
}
