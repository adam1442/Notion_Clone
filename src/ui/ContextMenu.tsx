import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { closeContextMenu, refreshMenu, useMenuStore, type MenuItem, type MenuOptions } from './menuStore';
import { countSelectable, filterMenuItems } from './menuFilter';
import { UiIcon } from './icons/UiIcon';
import { installMenuInput } from './menuInput';
import { createPortal } from 'react-dom';
import { isElement, overlayDoc, useOverlayDoc } from './overlayDoc';
import { labelParts, type LabelParts } from './menuLabels';
import { getMenuPrefs } from './menuPrefs';
import { recordMenuOpen } from './menuPerf';
import { MenuRow } from './MenuRow';

const SUBMENU_DELAY_MS = 120;
/** Longest a pending item switch is held back while the pointer travels towards an open submenu. */
const BRIDGE_MS = 280;
const TYPEAHEAD_RESET_MS = 700;
const AUTO_FILTER_MIN = 12;
const EDGE = 4;
const SCROLL_STEP = 9;

interface Pt {
  x: number;
  y: number;
}

interface PanelProps {
  items: MenuItem[];
  options?: MenuOptions;
  x: number;
  y: number;
  /** Rect of the parent item (submenus only). */
  anchor?: DOMRect;
  depth: number;
  autoFocus: boolean;
  /** Opened from the keyboard: mnemonics underlined, first item highlighted. */
  byKeyboard?: boolean;
  /** `performance.now()` of the open request (root panel only; feeds the menu-open timing). */
  t0?: number;
  onCloseSelf(): void;
  /** Pointer entered this (sub)panel: the parent cancels a pending item switch. */
  onPointerInside?(): void;
}

interface SubState {
  index: number;
  byKeyboard: boolean;
  rect: DOMRect;
}

const enabledIndexes = (items: MenuItem[]): number[] => {
  const out: number[] = [];
  items.forEach((it, i) => {
    if (!it.separator && !it.header && !it.disabled) out.push(i);
  });
  return out;
};

const plainLabel = (p: LabelParts): string => p.before + p.mn + p.after;

/** Is `p` inside triangle (a, b, c)? Used for the submenu “safe triangle”. */
function inTriangle(p: Pt, a: Pt, b: Pt, c: Pt): boolean {
  const s = (p1: Pt, p2: Pt, p3: Pt): number => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = s(p, a, b);
  const d2 = s(p, b, c);
  const d3 = s(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

function MenuPanel({ items: rawItems, options, x, y, anchor, depth, autoFocus, byKeyboard, t0, onCloseSelf, onPointerInside }: PanelProps) {
  const prefs = getMenuPrefs();
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const activeRef = useRef(-1);
  const origin = useRef<Pt | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [active, setActiveState] = useState(-1);
  const [sub, setSub] = useState<SubState | null>(null);
  const [showMn, setShowMn] = useState(!!byKeyboard && prefs.mnemonics);
  const [canScroll, setCanScroll] = useState({ up: false, down: false });
  const [query, setQuery] = useState('');
  const filterOpt = options?.filter;
  const showFilter = depth === 0 && filterOpt !== false && countSelectable(rawItems) > (filterOpt?.minItems ?? AUTO_FILTER_MIN);
  const items = useMemo(() => (showFilter ? filterMenuItems(rawItems, query) : rawItems), [rawItems, query, showFilter]);
  const labels = useMemo(() => labelParts(items), [items]);
  const hasIcons = prefs.icons && items.some((i) => i.icon || i.symbol);
  const slot = hasIcons || items.some((i) => i.checked !== undefined);
  const hasSticky = items.some((i) => i.sticky);

  const setActive = useCallback((i: number) => {
    activeRef.current = i;
    setActiveState(i);
  }, []);

  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const up = el.scrollTop > 1;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setCanScroll((c) => (c.up === up && c.down === down ? c : { up, down }));
  }, []);

  // Geometry is computed once per open: one read of the panel size, whole-pixel result (fractions blur text at 125/150 % DPI).
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const view = el.ownerDocument.defaultView ?? window;
    const vw = view.innerWidth;
    const vh = view.innerHeight;
    let left = x;
    let top = y;
    if (anchor) {
      left = anchor.right - 2;
      if (left + w > vw - EDGE) left = anchor.left - w + 2; // flip to the left side
      top = anchor.top - 5;
      if (top + h > vh - EDGE) top = anchor.bottom - h + 5; // flip upwards: bottom edges aligned
    } else if (top + h > vh - EDGE && y - h >= EDGE) {
      top = y - h; // open above the pointer, like native menus
    }
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
    top = Math.max(EDGE, Math.min(top, vh - h - EDGE));
    setPos({ left: Math.round(left), top: Math.round(top) });
    measureScroll();
    if (t0 !== undefined) requestAnimationFrame(() => recordMenuOpen(t0));
  }, [x, y, anchor, measureScroll, t0]);

  useEffect(() => {
    if (autoFocus) {
      (showFilter ? filterRef.current : panelRef.current)?.focus({ preventScroll: true });
      if (depth > 0 || byKeyboard) setActive(enabledIndexes(items)[0] ?? -1);
    }
    // initial focus only: `items` changes after every keepOpenOnClick refresh and must not reset the highlight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, depth, byKeyboard, showFilter]);

  // In a child window the first focus attempt can run while the panel is still hidden: retry once it is placed.
  const placed = pos !== null;
  useEffect(() => {
    const el = panelRef.current;
    if (placed && autoFocus && el && !el.contains(el.ownerDocument.activeElement)) (showFilter ? filterRef.current : el)?.focus({ preventScroll: true });
  }, [placed, autoFocus, showFilter]);

  useEffect(() => {
    if (query) setActive(enabledIndexes(items)[0] ?? -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      if (scrollTimer.current !== null) clearInterval(scrollTimer.current);
    },
    [],
  );

  const clearTimer = useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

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

  const openSub = useCallback((i: number, kb: boolean): void => {
    const el = itemRefs.current[i];
    if (el) setSub({ index: i, byKeyboard: kb, rect: el.getBoundingClientRect() });
  }, []);

  const closeSub = useCallback(() => {
    setSub(null);
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  const activate = (i: number): void => {
    const it = items[i];
    if (!it || it.separator || it.header || it.disabled) return;
    if (it.submenu) {
      openSub(i, true);
      return;
    }
    if (it.keepOpenOnClick) {
      it.run?.();
      refreshMenu();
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

  const mnemonic = (k: string): boolean => {
    const hits = enabledIndexes(items).filter((i) => labels[i].key === k);
    if (hits.length === 0) return false;
    const next = hits.length === 1 ? hits[0] : (hits.find((i) => i > active) ?? hits[0]);
    setActive(next);
    if (hits.length === 1) activate(next);
    return true;
  };

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    e.stopPropagation();
    const k = e.key;
    if (e.target === filterRef.current && !e.altKey && (k.length === 1 || k === 'Backspace' || k === 'Delete' || k === 'Home' || k === 'End' || k === 'ArrowLeft' || (k === 'ArrowRight' && !items[active]?.submenu))) return; // typing in the filter field
    if (k === 'Alt') {
      if (prefs.mnemonics) setShowMn(true);
      e.preventDefault(); // keep WebView2 from focusing its own menu bar
      return;
    }
    if (e.altKey && k.length === 1) {
      mnemonic(k.toLowerCase());
      e.preventDefault();
      return;
    }
    switch (k) {
      case 'ArrowDown': move(1); break;
      case 'ArrowUp': move(-1); break;
      case 'Home': case 'PageUp': move('first'); break;
      case 'End': case 'PageDown': move('last'); break;
      case 'ArrowRight':
        if (active >= 0 && items[active]?.submenu && !items[active].disabled) openSub(active, true);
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
        if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          if (!mnemonic(k.toLowerCase())) typeAhead(k);
        } else return;
    }
    e.preventDefault();
  };

  const doHover = useCallback(
    (i: number): void => {
      const it = items[i];
      setActive(i);
      clearTimer();
      if (it.submenu && !it.disabled) {
        if (sub?.index !== i) timer.current = setTimeout(() => openSub(i, false), SUBMENU_DELAY_MS);
      } else if (sub) {
        timer.current = setTimeout(() => setSub(null), SUBMENU_DELAY_MS);
      }
    },
    [items, sub, setActive, clearTimer, openSub],
  );

  /** Hover bridge: while the pointer travels diagonally towards an open submenu, other rows must not steal the highlight. */
  const onHover = useCallback(
    (i: number, px: number, py: number): void => {
      if (sub && i !== sub.index && origin.current) {
        const subEl = panelRef.current?.ownerDocument.querySelector<HTMLElement>(`[data-menu-root][data-depth="${depth + 1}"]`);
        if (subEl) {
          const r = subEl.getBoundingClientRect();
          const nearX = r.left >= (panelRef.current?.getBoundingClientRect().right ?? 0) - 4 ? r.left : r.right;
          if (inTriangle({ x: px, y: py }, origin.current, { x: nearX, y: r.top }, { x: nearX, y: r.bottom })) {
            clearTimer();
            timer.current = setTimeout(() => doHover(i), BRIDGE_MS);
            return;
          }
        }
      }
      doHover(i);
    },
    [sub, depth, doHover, clearTimer],
  );

  const onPanelMove = (e: { clientX: number; clientY: number }): void => {
    if (sub && activeRef.current === sub.index) origin.current = { x: e.clientX, y: e.clientY };
  };

  const setRef = useCallback((i: number, el: HTMLDivElement | null): void => {
    itemRefs.current[i] = el;
  }, []);
  const activateRef = useRef(activate);
  activateRef.current = activate;
  const onActivate = useCallback((i: number): void => activateRef.current(i), []);

  const renderRow = (it: MenuItem, i: number) => (
    <MenuRow
      key={it.id}
      it={it}
      parts={labels[i]}
      index={i}
      active={active === i}
      expanded={sub?.index === i}
      slot={slot}
      showIcons={hasIcons}
      showShortcuts={prefs.shortcuts}
      setRef={setRef}
      onHover={onHover}
      onActivate={onActivate}
    />
  );

  const subItem = sub ? items[sub.index] : undefined;
  const filterLabel = filterOpt ? filterOpt.placeholder : undefined;

  return (
    <>
      <div
        ref={panelRef}
        className="menu"
        role="menu"
        aria-orientation="vertical"
        tabIndex={-1}
        data-menu-root=""
        data-mn={showMn ? 'true' : undefined}
        data-depth={depth}
        style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', maxHeight: overlayDoc().documentElement.clientHeight - 2 * EDGE, minWidth: options?.minWidth }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key === 'Alt' && !byKeyboard) setShowMn(false);
        }}
        onPointerMove={onPanelMove}
        onPointerEnter={onPointerInside}
        onContextMenu={(e) => e.preventDefault()}
      >
        {showFilter && (
          <div className="menu-filter">
            <input
              ref={filterRef}
              className="menu-filter-input"
              type="text"
              value={query}
              placeholder={filterLabel ?? 'Filter…'}
              aria-label={filterLabel ?? 'Filter'}
              spellCheck={false}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        {canScroll.up && (
          <div className="menu-chev" data-edge="top" aria-hidden="true" onPointerEnter={() => startScroll(-1)} onPointerLeave={stopScroll} onClick={() => scrollRef.current?.scrollBy({ top: -120 })}>
            <UiIcon name="chevron-up" size={16} />
          </div>
        )}
        <div ref={scrollRef} className="menu-scroll" onScroll={measureScroll}>
          {items.map((it, i) => (it.sticky ? null : renderRow(it, i)))}
        </div>
        {canScroll.down && (
          <div className="menu-chev" data-edge="bottom" aria-hidden="true" onPointerEnter={() => startScroll(1)} onPointerLeave={stopScroll} onClick={() => scrollRef.current?.scrollBy({ top: 120 })}>
            <UiIcon name="chevron-down" size={16} />
          </div>
        )}
        {hasSticky && <div className="menu-sticky">{items.map((it, i) => (it.sticky ? renderRow(it, i) : null))}</div>}
      </div>
      {sub && subItem?.submenu && (
        <MenuPanel
          key={subItem.id}
          items={subItem.submenu}
          x={0}
          y={0}
          anchor={sub.rect}
          depth={depth + 1}
          autoFocus={sub.byKeyboard}
          byKeyboard={showMn || byKeyboard}
          onCloseSelf={closeSub}
          onPointerInside={clearTimer}
        />
      )}
    </>
  );
}

/** Mount once at the app root. Open menus with `showContextMenu` / `showMenuBelow`. */
export function ContextMenuHost() {
  const open = useMenuStore((s) => s.open);

  const doc = useOverlayDoc((s) => s.doc);

  useEffect(() => installMenuInput(doc), [doc]);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null): boolean => isElement(t) && !!t.closest('[data-menu-root]');
    const down = (e: PointerEvent): void => {
      if (!inside(e.target)) closeContextMenu();
    };
    const scroll = (e: Event): void => {
      if (!inside(e.target)) closeContextMenu();
    };
    const close = (): void => closeContextMenu();
    doc.addEventListener('pointerdown', down, true);
    doc.addEventListener('scroll', scroll, true);
    doc.defaultView?.addEventListener('blur', close);
    doc.defaultView?.addEventListener('resize', close);
    return () => {
      doc.removeEventListener('pointerdown', down, true);
      doc.removeEventListener('scroll', scroll, true);
      doc.defaultView?.removeEventListener('blur', close);
      doc.defaultView?.removeEventListener('resize', close);
    };
  }, [open, doc]);

  if (!open) return null;
  return createPortal(<MenuPanel key={open.key} items={open.items} options={open.options} x={open.x} y={open.y} depth={0} autoFocus byKeyboard={open.byKeyboard} t0={open.t0} onCloseSelf={closeContextMenu} />, doc.body);
}
