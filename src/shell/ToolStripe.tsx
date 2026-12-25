import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { useLayout } from '@/state/layout.store';
import { UiIcon } from '@/ui/icons/UiIcon';
import { showContextMenu } from '@/ui/menuStore';
import { placementForDrop, resolveEntry, splitOverflow, stripeCapacity, type StripeGroup, type StripeSide } from '@/state/sidebar';
import { useToolWindowRegistry } from './toolWindows';
import { GAPS, buttonSize, useSidebarPrefs } from './sidebar/prefs';
import { useShownSet } from './sidebar/sidebarState';
import { StripeButton } from './sidebar/StripeButton';
import { buildAllWindowsMenu, buildOverflowMenu, buildStripeMenu, STRIPE_MENU_OPTIONS } from './sidebar/stripeMenu';
import { buildStripeModel, type StripeItem } from './sidebar/stripeModel';

/** Fixed vertical space: paddings + group gap + the permanent “All Tool Windows” button. */
const FIXED_PX = 48;
const ALL_ID = '__all';
const MORE_ID = '__more';

/** The dragged window lives at module level: a drag can start in the left stripe and end in the right one. */
let dragged: string | null = null;

interface DropMark { id?: string; pos?: 'before' | 'after'; group?: StripeGroup }

/**
 * Left stripe: left-anchored windows (top/bottom group) + bottom-anchored windows (lower group, Rider-like).
 * Right stripe: right-anchored windows. What is shown is decided by `stripeConfig` (see state/sidebar.ts), never by registration alone.
 */
export function ToolStripe({ side }: { side: StripeSide }) {
  const descs = useToolWindowRegistry((s) => s.items);
  const config = useLayout((s) => s.stripeConfig);
  const active = useLayout((s) => s.active);
  const floatOpen = useLayout((s) => s.floatOpen);
  const toggle = useLayout((s) => s.toggleToolWindow);
  const place = useLayout((s) => s.placeToolWindow);
  const shown = useShownSet();
  const prefs = useSidebarPrefs();
  const navRef = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [mark, setMark] = useState<DropMark | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const model = useMemo(() => buildStripeModel(side, descs, config, shown, active, prefs.temporary, floatOpen), [side, descs, config, shown, active, prefs.temporary, floatOpen]);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setHeight(Math.round(entries[0].contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const btn = buttonSize(prefs);
  const gap = GAPS[prefs.spacing];
  const all = useMemo(() => [...model.top, ...model.bottom], [model]);
  const cap = height > 0 ? stripeCapacity(height, btn + gap, FIXED_PX, all.length) : Infinity;
  const { kept, overflow } = useMemo(() => splitOverflow(all, cap), [all, cap]);
  const keptIds = new Set(kept.map((i) => i.id));
  const top = model.top.filter((i) => keptIds.has(i.id));
  const bottom = model.bottom.filter((i) => keptIds.has(i.id));
  const tabbableId = focusId && (keptIds.has(focusId) || focusId === ALL_ID || focusId === MORE_ID) ? focusId : kept[0]?.id ?? ALL_ID;

  const endDrag = (): void => { dragged = null; setDragId(null); setMark(null); };

  const commitDrop = (group: StripeGroup, beforeId: string | null): void => {
    const id = dragged;
    endDrag();
    if (!id) return;
    const i = descs.findIndex((d) => d.id === id);
    if (i < 0) return;
    const p = placementForDrop(side, group, resolveEntry(descs[i], i, config).anchor);
    place(id, { ...p, beforeId });
  };

  const dndFor = (item: StripeItem, list: StripeItem[]): Parameters<typeof StripeButton>[0]['dnd'] => ({
    onDragStart: (e: DragEvent) => {
      dragged = item.id;
      setDragId(item.id);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-kekenik-stripe', item.id);
    },
    onDragEnd: endDrag,
    onDragOver: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const pos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
      setMark((m) => (m?.id === item.id && m.pos === pos ? m : { id: item.id, pos }));
    },
    onDrop: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const before = e.clientY < r.top + r.height / 2;
      const next = list[list.indexOf(item) + 1];
      const nextId = [next].concat(list.slice(list.indexOf(item) + 2)).find((x) => x && x.id !== dragged)?.id ?? null;
      commitDrop(item.entry.anchor === 'bottom' ? 'bottom' : item.entry.group, before ? item.id : nextId);
    },
  });

  const groupDnd = (group: StripeGroup) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      setMark((m) => (m?.group === group && !m.id ? m : { group }));
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMark(null);
    },
    onDrop: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      commitDrop(group, null);
    },
  });

  const openMenuFor = (el: Element | null, build: () => ReturnType<typeof buildAllWindowsMenu>, filter: boolean): void => {
    const r = (el ?? navRef.current)?.getBoundingClientRect();
    if (!r) return;
    showContextMenu({ clientX: side === 'left' ? r.right + 4 : r.left - 4, clientY: r.top }, build, filter ? STRIPE_MENU_OPTIONS : { filter: { placeholder: 'Filter tool windows…', minItems: 12 } });
  };

  const onContextMenu = (e: ReactMouseEvent): void => {
    const id = (e.target as Element).closest('[data-stripe-id]')?.getAttribute('data-stripe-id') ?? undefined;
    showContextMenu(e, () => buildStripeMenu(id && id !== ALL_ID && id !== MORE_ID ? id : undefined), STRIPE_MENU_OPTIONS);
  };

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key) || e.altKey || e.ctrlKey) return;
    const list = Array.from(navRef.current?.querySelectorAll<HTMLButtonElement>('button[data-stripe-btn]') ?? []);
    if (!list.length) return;
    const cur = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (cur + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    e.preventDefault();
    list[next]?.focus();
  };

  const group = (g: StripeGroup, list: StripeItem[], extra?: ReactNode) => (
    <div className={`stripe-group${g === 'bottom' ? ' stripe-bottom' : ''}`} data-group={g} data-drop={mark?.group === g && !mark.id ? 'end' : undefined} role="presentation" {...groupDnd(g)}>
      {list.map((item) => (
        <StripeButton
          key={item.id}
          item={item}
          side={side}
          prefs={prefs}
          tabbable={tabbableId === item.id}
          dragged={dragId === item.id}
          drop={mark?.id === item.id ? mark.pos : undefined}
          onToggle={() => toggle(item.id)}
          dnd={dndFor(item, list)}
        />
      ))}
      {extra}
    </div>
  );

  const style = { '--stripe-btn': `${btn}px`, '--stripe-gap': `${gap}px` } as CSSProperties;
  const moreBtn = overflow.length > 0 && (
    <button
      type="button" className="ibtn stripe-btn" data-stripe-btn="" data-stripe-id={MORE_ID} tabIndex={tabbableId === MORE_ID ? 0 : -1}
      aria-label={`${overflow.length} more tool windows`} aria-haspopup="menu" data-tooltip={`${overflow.length} more tool windows`} data-tooltip-side={side === 'left' ? 'right' : 'left'}
      onClick={(e) => openMenuFor(e.currentTarget, () => buildOverflowMenu(overflow.map((o) => o.id)), false)}
    >
      <UiIcon name="more-v" size={18} />
      <span className="stripe-count" aria-hidden="true">{overflow.length}</span>
    </button>
  );
  const allBtn = (
    <button
      type="button" className="ibtn stripe-more" data-stripe-btn="" data-stripe-id={ALL_ID} tabIndex={tabbableId === ALL_ID ? 0 : -1}
      aria-label="All Tool Windows" aria-haspopup="menu" data-tooltip="All Tool Windows" data-tooltip-side={side === 'left' ? 'right' : 'left'}
      onClick={(e) => openMenuFor(e.currentTarget, buildAllWindowsMenu, false)}
    >
      <UiIcon name="more-h" size={16} />
    </button>
  );

  return (
    <nav
      ref={navRef}
      className="stripe"
      data-side={side}
      data-autohide={prefs.autohide ? 'true' : undefined}
      data-dragging={dragId ? 'true' : undefined}
      style={style}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={`${side} tool windows`}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onFocus={(e) => { const id = (e.target as Element).closest('[data-stripe-id]')?.getAttribute('data-stripe-id'); if (id) setFocusId(id); }}
    >
      <div className="stripe-inner">
        {group('top', top)}
        {group('bottom', bottom, <>{moreBtn}{allBtn}</>)}
      </div>
    </nav>
  );
}
