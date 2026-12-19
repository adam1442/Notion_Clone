import type { ButtonHTMLAttributes } from 'react';
import { UiIcon } from '@/ui/icons/UiIcon';
import type { StripeSide } from '@/state/sidebar';
import type { SidebarPrefs } from './prefs';
import { shortcutOf } from './stripeMenu';
import type { StripeItem } from './stripeModel';

export interface StripeButtonProps {
  item: StripeItem;
  side: StripeSide;
  prefs: SidebarPrefs;
  tabbable: boolean;
  dragged: boolean;
  drop?: 'before' | 'after';
  onToggle(): void;
  dnd: Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onDragStart' | 'onDragEnd' | 'onDragOver' | 'onDrop' | 'onDragLeave'>;
}

/** One tool window icon. Tooltips use the shared `data-tooltip*` host (no per-button React cost). */
export function StripeButton({ item, side, prefs, tabbable, dragged, drop, onToggle, dnd }: StripeButtonProps) {
  const { d, active, temporary } = item;
  return (
    <button
      type="button"
      className="ibtn stripe-btn"
      data-stripe-btn=""
      data-stripe-id={d.id}
      aria-label={temporary ? `${d.title} (temporary)` : d.title}
      aria-pressed={active}
      data-active={active ? 'true' : undefined}
      data-temp={temporary ? 'true' : undefined}
      data-dragged={dragged ? 'true' : undefined}
      data-drop={drop}
      data-tooltip={temporary ? `${d.title} (temporary — hidden from sidebar)` : d.title}
      data-tooltip-shortcut={shortcutOf(d)}
      data-tooltip-desc={prefs.tooltips ? d.description : undefined}
      data-tooltip-side={side === 'left' ? 'right' : 'left'}
      tabIndex={tabbable ? 0 : -1}
      draggable
      onClick={onToggle}
      {...dnd}
    >
      <UiIcon name={d.icon} size={prefs.compact ? 18 : 20} strokeWidth={1.5} />
      {prefs.numbers && d.shortcutIndex !== undefined && <span className="stripe-num" aria-hidden="true">{d.shortcutIndex}</span>}
    </button>
  );
}
