import { memo, useId, useImperativeHandle, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type Ref } from 'react';
import { useVirtualWindow } from './useVirtualWindow';

export interface VirtualListHandle {
  scrollToIndex(index: number): void;
  focus(): void;
}

export interface VirtualListProps {
  count: number;
  /** Return the row content. Wrap in useCallback so memoized rows are not invalidated. */
  renderRow(index: number, active: boolean): ReactNode;
  rowHeight?: number;
  ariaLabel: string;
  className?: string;
  /** Controlled active row; omit for internal state. */
  activeIndex?: number;
  onActiveIndexChange?(index: number): void;
  onActivate?(index: number): void;
  getTypeAheadText?(index: number): string;
  ref?: Ref<VirtualListHandle>;
}

interface RowProps {
  index: number;
  top: number;
  height: number;
  active: boolean;
  domId: string;
  render(index: number, active: boolean): ReactNode;
  onClick(index: number): void;
}

const Row = memo(function Row({ index, top, height, active, domId, render, onClick }: RowProps) {
  return (
    <div id={domId} className="vrow" role="option" aria-selected={active} data-active={active || undefined} style={{ top, height }} onClick={() => onClick(index)}>
      {render(index, active)}
    </div>
  );
});

/** Windowed single-select list with arrow/Home/End/PageUp/PageDown/Enter/type-ahead keyboard support. */
export function VirtualList({ count, renderRow, rowHeight = 24, ariaLabel, className, activeIndex, onActiveIndexChange, onActivate, getTypeAheadText, ref }: VirtualListProps) {
  const win = useVirtualWindow(count, rowHeight);
  const base = useId();
  const [inner, setInner] = useState(0);
  const typed = useRef({ text: '', at: 0 });
  const active = Math.min(activeIndex ?? inner, Math.max(0, count - 1));

  const setActive = (i: number): void => {
    const next = Math.max(0, Math.min(count - 1, i));
    setInner(next);
    onActiveIndexChange?.(next);
    win.scrollToIndex(next);
  };

  useImperativeHandle(ref, () => ({ scrollToIndex: win.scrollToIndex, focus: () => win.ref.current?.focus() }), [win.scrollToIndex, win.ref]);

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    switch (e.key) {
      case 'ArrowDown': setActive(active + 1); break;
      case 'ArrowUp': setActive(active - 1); break;
      case 'Home': setActive(0); break;
      case 'End': setActive(count - 1); break;
      case 'PageDown': setActive(active + win.pageSize); break;
      case 'PageUp': setActive(active - win.pageSize); break;
      case 'Enter': onActivate?.(active); break;
      default: {
        if (!getTypeAheadText || e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) return;
        const now = Date.now();
        const t = typed.current;
        t.text = now - t.at > 700 ? e.key : t.text + e.key;
        t.at = now;
        const q = t.text.toLowerCase();
        for (let k = 0; k < count; k++) {
          const i = (active + (t.text.length > 1 ? 0 : 1) + k) % count;
          if (getTypeAheadText(i).toLowerCase().startsWith(q)) {
            setActive(i);
            break;
          }
        }
      }
    }
    e.preventDefault();
  };

  const rows: ReactNode[] = [];
  for (let i = win.start; i < win.end; i++) {
    rows.push(<Row key={i} index={i} top={i * rowHeight} height={rowHeight} active={i === active} domId={`${base}-${i}`} render={renderRow} onClick={setActive} />);
  }

  return (
    <div
      ref={win.ref}
      className={`vlist${className ? ` ${className}` : ''}`}
      role="listbox"
      aria-label={ariaLabel}
      aria-activedescendant={count > 0 ? `${base}-${active}` : undefined}
      tabIndex={0}
      onScroll={win.onScroll}
      onKeyDown={onKeyDown}
    >
      <div style={{ height: win.totalHeight, position: 'relative' }}>{rows}</div>
    </div>
  );
}
