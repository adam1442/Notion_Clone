import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { closeContextMenu, useMenuStore, type MenuItem } from './contextMenu';
import { UiIcon } from './icons/UiIcon';
import { FileIcon } from './icons/FileIcon';
import type { SymbolId } from './icons/sprite';
import { installMenuInput } from './menuInput';
import { labelParts, type LabelParts } from './menuLabels';

const SUBMENU_DELAY_MS = 150;
const TYPEAHEAD_RESET_MS = 700;
const EDGE = 4;
const SCROLL_STEP = 9;

interface PanelProps {
  items: MenuItem[];
  x: number;
  y: number;
  /** Rect of the parent item (submenus only). */
  anchor?: DOMRect;
  depth: number;
  autoFocus: boolean;
  /** Opened from the keyboard: mnemonics underlined, first item highlighted. */
  byKeyboard?: boolean;
  onCloseSelf(): void;
}

function enabledIndexes(items: MenuItem[]): number[] {
  const out: number[] = [];
  items.forEach((it, i) => {
    if (!it.separator && !it.disabled) out.push(i);
  });
  return out;
}

const plainLabel = (p: LabelParts): string => p.before + p.mn + p.after;

function MenuPanel({ items, x, y, anchor, depth, autoFocus, byKeyboard, onCloseSelf }: PanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [active, setActive] = useState(-1);
  const [sub, setSub] = useState<{ index: number; byKeyboard: boolean } | null>(null);
  const [showMn, setShowMn] = useState(!!byKeyboard);
  const [canScroll, setCanScroll] = useState({ up: false, down: false });
  const labels = labelParts(items);

  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const up = el.scrollTop > 1;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setCanScroll((c) => (c.up === up && c.down === down ? c : { up, down }));
  }, []);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (anchor) {
      left = anchor.right - 2;
      if (left + w > vw - EDGE) left = anchor.left - w + 2; // flip to the left side
      top = anchor.top - 4;
      if (top + h > vh - EDGE) top = anchor.bottom - h + 4; // flip upwards: bottom edges aligned
    } else if (top + h > vh - EDGE && y - h >= EDGE) {
      top = y - h; // open above the pointer, like native menus
    }
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
    top = Math.max(EDGE, Math.min(top, vh - h - EDGE));
    // Whole pixels: fractional offsets blur text at 125 % / 150 % DPI.
    setPos({ left: Math.round(left), top: Math.round(top) });
    measureScroll();
  }, [x, y, anchor, measureScroll]);

  useEffect(() => {
    if (autoFocus) {
      panelRef.current?.focus({ preventScroll: true });
      if (depth > 0 || byKeyboard) setActive(enabledIndexes(items)[0] ?? -1);
    }
  }, [autoFocus, depth, items, byKeyboard]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      if (scrollTimer.current !== null) clearInterval(scrollTimer.current);
    },
    [],
  );

  const clearTimer = (): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  const startScroll = (dir: 1 | -1): void => {
    if (scrollTimer.current !== null) clearInterval(scrollTimer.current);
    scrollTimer.current = setInterval(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop += dir * SCROLL_STEP;
    }, 16);
  };
  const stopScroll = (): void => {
    if (scrollTimer.current !== null) clearInterval(scrollTimer.current);
    scrollTimer.current = null;
  };

  const closeSub = useCallback(() => {
    setSub(null);
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  const activate = (i: number): void => {
    const it = items[i];
    if (!it || it.separator || it.disabled) return;
    if (it.submenu) {
      setSub({ index: i, byKeyboard: true });
      return;
    }
    closeContextMenu();
    it.run?.();
  };

  const move = (dir: 1 | -1 | 'first' | 'last'): void => {
    const en = enabledIndexes(items);
    if (en.length === 0) return;
    let next: number;
    if (dir === 'first') next = en[0];
    else if (dir === 'last') next = en[en.length - 1];
    else {
      const cur = en.indexOf(active);
      next = cur < 0 ? (dir === 1 ? en[0] : en[en.length - 1]) : en[(cur + dir + en.length) % en.length];
    }
    setActive(next);
    itemRefs.current[next]?.scrollIntoView({ block: 'nearest' });
  };

  const typeAhead = (ch: string): void => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_RESET_MS ? ch : t.text + ch;
    t.at = now;
    const q = t.text.toLowerCase();
    const en = enabledIndexes(items);
    const from = t.text.length > 1 ? en.indexOf(active) : en.indexOf(active) + 1;
    const ordered = [...en.slice(Math.max(from, 0)), ...en.slice(0, Math.max(from, 0))];
    const hit = ordered.find((i) => plainLabel(labels[i]).toLowerCase().startsWith(q));
    if (hit !== undefined) {
      setActive(hit);
      itemRefs.current[hit]?.scrollIntoView({ block: 'nearest' });
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === 'Alt') {
      setShowMn(true);
      e.preventDefault(); // keep WebView2 from focusing its own menu bar
      return;
    }
    if (e.altKey && e.key.length === 1) {
      const k = e.key.toLowerCase();
      const hit = labels.findIndex((l, i) => l.key === k && !items[i].disabled);
      if (hit >= 0) {
        setActive(hit);
        activate(hit);
      }
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'ArrowDown': move(1); break;
      case 'ArrowUp': move(-1); break;
      case 'Home': move('first'); break;
      case 'End': move('last'); break;
      case 'PageDown': move('last'); break;
      case 'PageUp': move('first'); break;
      case 'ArrowRight':
        if (active >= 0 && items[active]?.submenu && !items[active].disabled) setSub({ index: active, byKeyboard: true });
        break;
      case 'ArrowLeft':
        if (depth > 0) onCloseSelf();
        break;
      case 'Enter':
      case ' ':
        activate(active);
        break;
      case 'Escape':
        if (depth > 0) onCloseSelf();
        else closeContextMenu();
        break;
      case 'Tab':
        closeContextMenu();
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) typeAhead(e.key);
        else return;
    }
    e.preventDefault();
  };

  const hover = (i: number): void => {
    const it = items[i];
    setActive(i);
    clearTimer();
    if (it.submenu && !it.disabled) {
      if (sub?.index !== i) timer.current = setTimeout(() => setSub({ index: i, byKeyboard: false }), SUBMENU_DELAY_MS);
    } else if (sub) {
      timer.current = setTimeout(() => setSub(null), SUBMENU_DELAY_MS);
    }
  };

  const hasIcons = items.some((i) => i.icon || i.symbol);
  const hasChecks = items.some((i) => i.checked !== undefined);
  const subItem = sub ? items[sub.index] : undefined;
  const subEl = sub ? itemRefs.current[sub.index] : null;

  return (
    <div
      ref={panelRef}
      className="menu"
      role="menu"
      aria-orientation="vertical"
      tabIndex={-1}
      data-menu-root=""
      data-mn={showMn ? 'true' : undefined}
      data-depth={depth}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', maxHeight: window.innerHeight - 2 * EDGE }}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if (e.key === 'Alt' && !byKeyboard) setShowMn(false);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {canScroll.up && (
        <div className="menu-chev" data-edge="top" aria-hidden="true" onPointerEnter={() => startScroll(-1)} onPointerLeave={stopScroll} onClick={() => scrollRef.current?.scrollBy({ top: -120 })}>
          <UiIcon name="chevron-up" size={14} />
        </div>
      )}
      <div ref={scrollRef} className="menu-scroll" onScroll={measureScroll}>
        {items.map((it, i) =>
          it.separator ? (
            <div key={it.id} className="menu-sep" role="separator" />
          ) : (
            <div
              key={it.id}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              className="menu-item"
              role={it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={it.checked}
              aria-disabled={it.disabled || undefined}
              aria-haspopup={it.submenu ? 'menu' : undefined}
              aria-expanded={it.submenu ? sub?.index === i : undefined}
              data-active={active === i || sub?.index === i ? 'true' : undefined}
              data-danger={it.danger ? 'true' : undefined}
              onPointerEnter={() => hover(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => activate(i)}
            >
              {hasChecks && <span className="mi-slot">{it.checked && <UiIcon name="check" size={14} strokeWidth={2} />}</span>}
              {hasIcons && <span className="mi-slot">{it.symbol ? <FileIcon symbol={it.symbol as SymbolId} size={15} /> : it.icon && <UiIcon name={it.icon} size={15} />}</span>}
              <span className="mi-label">
                {labels[i].mn ? (
                  <Fragment>
                    {labels[i].before}
                    <span className="mi-mn">{labels[i].mn}</span>
                    {labels[i].after}
                  </Fragment>
                ) : (
                  labels[i].before
                )}
              </span>
              {it.shortcut && <span className="mi-shortcut">{it.shortcut}</span>}
              {it.submenu && <UiIcon name="chevron-right" size={14} className="mi-arrow" />}
            </div>
          ),
        )}
      </div>
      {canScroll.down && (
        <div className="menu-chev" data-edge="bottom" aria-hidden="true" onPointerEnter={() => startScroll(1)} onPointerLeave={stopScroll} onClick={() => scrollRef.current?.scrollBy({ top: 120 })}>
          <UiIcon name="chevron-down" size={14} />
        </div>
      )}
      {sub && subItem?.submenu && subEl && (
        <MenuPanel
          key={subItem.id}
          items={subItem.submenu}
          x={0}
          y={0}
          anchor={subEl.getBoundingClientRect()}
          depth={depth + 1}
          autoFocus={sub.byKeyboard}
          byKeyboard={showMn || byKeyboard}
          onCloseSelf={closeSub}
        />
      )}
    </div>
  );
}

/** Mount once at the app root. Open menus with `showContextMenu` / `showMenuBelow`. */
export function ContextMenuHost() {
  const open = useMenuStore((s) => s.open);

  useEffect(() => installMenuInput(), []);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null): boolean => t instanceof Element && !!t.closest('[data-menu-root]');
    const down = (e: PointerEvent): void => {
      if (!inside(e.target)) closeContextMenu();
    };
    const scroll = (e: Event): void => {
      if (!inside(e.target)) closeContextMenu();
    };
    const close = (): void => closeContextMenu();
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (!open) return null;
  return <MenuPanel key={open.key} items={open.items} x={open.x} y={open.y} depth={0} autoFocus byKeyboard={open.byKeyboard} onCloseSelf={closeContextMenu} />;
}
