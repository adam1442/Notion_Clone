import { useMemo, useRef, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { useLayout } from '@/state/layout.store';
import { IconButton } from '@/ui/IconButton';
import { menuSeparator, showContextMenu, type MenuItem } from '@/ui/contextMenu';
import { useToolWindowRegistry, type ToolWindowDescriptor } from './toolWindows';

function ordered(list: ToolWindowDescriptor[], order: string[] | undefined): ToolWindowDescriptor[] {
  if (!order) return list;
  const rank = (id: string): number => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return [...list].sort((a, b) => rank(a.id) - rank(b.id));
}

/**
 * Left stripe: left-anchored windows on top, bottom-anchored windows in the lower group (Rider-like).
 * Right stripe: right-anchored windows, grouped by `stripeGroup`.
 */
export function ToolStripe({ side }: { side: 'left' | 'right' }) {
  const items = useToolWindowRegistry((s) => s.items);
  const active = useLayout((s) => s.active);
  const order = useLayout((s) => s.stripeOrder);
  const toggle = useLayout((s) => s.toggleToolWindow);
  const hideAll = useLayout((s) => s.hideAll);
  const setStripeOrder = useLayout((s) => s.setStripeOrder);
  const drag = useRef<{ id: string; group: string } | null>(null);

  const [top, bottom] = useMemo(() => {
    const t = items.filter((d) => (side === 'left' ? d.anchor === 'left' : d.anchor === 'right' && d.stripeGroup === 'top'));
    const b = items.filter((d) => (side === 'left' ? d.anchor === 'bottom' : d.anchor === 'right' && d.stripeGroup === 'bottom'));
    return [ordered(t, order[`${side}:top`]), ordered(b, order[`${side}:bottom`])];
  }, [items, side, order]);

  const groupOf = (d: ToolWindowDescriptor): { key: string; list: ToolWindowDescriptor[] } => {
    const isTop = top.some((x) => x.id === d.id);
    return { key: `${side}:${isTop ? 'top' : 'bottom'}`, list: isTop ? top : bottom };
  };
  /** Moves `id` to the slot currently held by `target` (or by one step when `target` is a direction). */
  const move = (id: string, target: string | -1 | 1): void => {
    const d = items.find((x) => x.id === id);
    if (!d) return;
    const { key, list } = groupOf(d);
    const ids = list.map((x) => x.id);
    const from = ids.indexOf(id);
    const to = typeof target === 'number' ? from + target : ids.indexOf(target);
    if (from < 0 || to < 0 || to >= ids.length || to === from) return;
    ids.splice(from, 1);
    ids.splice(to, 0, id);
    setStripeOrder(key, ids);
  };

  const onDragOver = (d: ToolWindowDescriptor) => (e: DragEvent): void => {
    if (drag.current && drag.current.group === groupOf(d).key) e.preventDefault();
  };
  const onDrop = (d: ToolWindowDescriptor) => (e: DragEvent): void => {
    e.preventDefault();
    if (drag.current && drag.current.group === groupOf(d).key) move(drag.current.id, d.id);
    drag.current = null;
  };

  const menu = (current?: ToolWindowDescriptor): MenuItem[] => [
    ...(current
      ? [
          { id: 'toggle', label: active[current.anchor] === current.id ? `Hide ${current.title}` : `Show ${current.title}`, run: () => toggle(current.id) },
          { id: 'move-up', label: 'Move Earlier on Stripe', run: () => move(current.id, -1) },
          { id: 'move-down', label: 'Move Later on Stripe', run: () => move(current.id, 1) },
          menuSeparator('s0'),
        ]
      : []),
    ...items.map((d) => ({
      id: d.id,
      label: d.title,
      icon: d.icon,
      shortcut: d.shortcutIndex !== undefined ? `Alt+${d.shortcutIndex}` : undefined,
      checked: active[d.anchor] === d.id,
      run: () => toggle(d.id),
    })),
    menuSeparator('s1'),
    { id: 'hide-all', label: 'Hide All Tool Windows', run: hideAll },
  ];

  const button = (d: ToolWindowDescriptor) => (
    <IconButton
      key={d.id}
      icon={d.icon}
      title={d.title}
      shortcut={d.shortcutIndex !== undefined ? `Alt+${d.shortcutIndex}` : undefined}
      size="lg"
      tooltipSide={side === 'left' ? 'right' : 'left'}
      active={active[d.anchor] === d.id}
      onClick={() => toggle(d.id)}
      draggable
      onDragStart={(e: DragEvent) => { drag.current = { id: d.id, group: groupOf(d).key }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-kekenik-stripe', d.id); }}
      onDragEnd={() => { drag.current = null; }}
      onDragOver={onDragOver(d)}
      onDrop={onDrop(d)}
      onContextMenu={(e: ReactMouseEvent) => showContextMenu(e, menu(d))}
    />
  );

  return (
    <nav className="stripe" data-side={side} aria-label={`${side} tool windows`} onContextMenu={(e) => showContextMenu(e, menu())}>
      <div className="stripe-group">{top.map(button)}</div>
      <div className="stripe-group stripe-bottom">{bottom.map(button)}</div>
    </nav>
  );
}
