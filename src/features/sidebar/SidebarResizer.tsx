import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { SIDEBAR_MAX, SIDEBAR_MIN } from '@/core/model/schema';
import { useDirection, useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import styles from './Sidebar.module.css';

const KEY_STEP = 16;

/** Vertical splitter (WAI-ARIA "window splitter"): pointer drag + arrow keys, RTL-aware. */
export function SidebarResizer() {
  const t = useT();
  const dir = useDirection();
  const width = useUiStore((s) => s.sidebarWidth);
  const setWidth = useUiStore((s) => s.setSidebarWidth);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  // In RTL the sidebar sits on the right, so dragging left makes it wider.
  const sign = dir === 'rtl' ? -1 : 1;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width };
    document.body.dataset['resizing'] = 'true';
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return;
    setWidth(drag.current.startWidth + (event.clientX - drag.current.startX) * sign);
  };
  const end = (): void => {
    drag.current = null;
    delete document.body.dataset['resizing'];
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const grow = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const shrink = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === grow) setWidth(width + KEY_STEP);
    else if (event.key === shrink) setWidth(width - KEY_STEP);
    else if (event.key === 'Home') setWidth(SIDEBAR_MIN);
    else if (event.key === 'End') setWidth(SIDEBAR_MAX);
    else return;
    event.preventDefault();
  };

  return (
    // A focusable separator is an interactive widget per WAI-ARIA; the rules do not know that.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('sidebar.resize')}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={styles['resizer']}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
    />
  );
}
