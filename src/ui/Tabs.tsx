import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { UiIcon } from './icons/UiIcon';

export interface TabItem {
  id: string;
  title: string;
  icon?: ReactNode;
  modified?: boolean;
  pinned?: boolean;
  tooltip?: string;
}

export interface TabState {
  active: boolean;
  dragging: boolean;
}

export interface TabsProps<T extends TabItem> {
  tabs: readonly T[];
  activeId: string | null;
  onActivate(id: string): void;
  onClose?(id: string): void;
  onReorder?(from: number, to: number): void;
  onContextMenu?(id: string, e: ReactMouseEvent): void;
  /** Replace the default tab body (icon, title, modified dot / close button). */
  renderTab?(tab: T, state: TabState): ReactNode;
  className?: string;
}

const DRAG_THRESHOLD = 4;

/** Headless-ish tab strip: pointer reorder, middle-click close, wheel scroll, keeps the active tab visible. */
export function Tabs<T extends TabItem>({ tabs, activeId, onActivate, onClose, onReorder, onContextMenu, renderTab, className }: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const press = useRef<{ id: string; index: number; x: number; active: boolean } | null>(null);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [activeId, tabs.length]);

  const targetIndex = (clientX: number): number => {
    const els = Array.from(listRef.current?.children ?? []) as HTMLElement[];
    let idx = els.length - 1;
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (clientX < r.left + r.width / 2) {
        idx = i;
        break;
      }
    }
    return idx;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>, id: string, index: number): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.tab-close')) return;
    press.current = { id, index, x: e.clientX, active: false };
    onActivate(id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (!p || !onReorder) return;
    const dx = e.clientX - p.x;
    if (!p.active && Math.abs(dx) < DRAG_THRESHOLD) return;
    p.active = true;
    setDrag({ id: p.id, dx });
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (p.active) {
      const to = targetIndex(e.clientX);
      if (to !== p.index) onReorder?.(p.index, to);
    }
    setDrag(null);
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    const i = tabs.findIndex((t) => t.id === activeId);
    if (e.key === 'ArrowRight' && i < tabs.length - 1) onActivate(tabs[i + 1].id);
    else if (e.key === 'ArrowLeft' && i > 0) onActivate(tabs[i - 1].id);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={listRef}
      className={`tabs${className ? ` ${className}` : ''}`}
      role="tablist"
      onKeyDown={onKeyDown}
      onWheel={(e) => {
        if (listRef.current && e.deltaY !== 0) listRef.current.scrollLeft += e.deltaY;
      }}
    >
      {tabs.map((t, index) => {
        const active = t.id === activeId;
        const dragging = drag?.id === t.id;
        return (
          <div
            key={t.id}
            className="tab"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            data-active={active || undefined}
            data-dragging={dragging || undefined}
            data-pinned={t.pinned || undefined}
            data-tooltip={t.tooltip}
            data-tooltip-side="bottom"
            style={dragging ? { transform: `translateX(${drag.dx}px)` } : undefined}
            onPointerDown={(e) => onPointerDown(e, t.id, index)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onClose?.(t.id);
              }
            }}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onContextMenu={(e) => onContextMenu?.(t.id, e)}
          >
            {renderTab ? (
              renderTab(t, { active, dragging })
            ) : (
              <>
                {t.icon}
                <span className="tab-title">{t.title}</span>
                {onClose && (
                  <button className="tab-close" aria-label={`Close ${t.title}`} tabIndex={-1} data-modified={t.modified || undefined} onClick={() => onClose(t.id)}>
                    {t.modified ? <span className="tab-dot" /> : <UiIcon name="close" size={12} strokeWidth={2} />}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
