import { Fragment, memo, type ReactNode } from 'react';
import { UiIcon } from './icons/UiIcon';
import { FileIcon } from './icons/FileIcon';
import type { SymbolId } from './icons/sprite';
import type { LabelParts } from './menuLabels';
import type { MenuItem } from './menuStore';

export interface MenuRowProps {
  it: MenuItem;
  parts: LabelParts;
  index: number;
  active: boolean;
  /** The item's submenu is currently open. */
  expanded: boolean;
  /** Reserve the 20 px leading column (icons and/or check marks exist in this menu). */
  slot: boolean;
  showIcons: boolean;
  showShortcuts: boolean;
  setRef(i: number, el: HTMLDivElement | null): void;
  onHover(i: number, x: number, y: number): void;
  onActivate(i: number): void;
}

/** One menu row. Memoised: hovering re-renders only the two rows whose `active` flag changes. */
export const MenuRow = memo(function MenuRow(p: MenuRowProps) {
  const { it, parts: l, index: i } = p;
  if (it.separator) return <div className="menu-sep" role="separator" />;
  if (it.header) return <div className="menu-header" role="presentation">{it.label}</div>;

  const glyph = p.showIcons && (it.symbol || it.icon);
  let lead: ReactNode = null;
  if (glyph) lead = it.symbol ? <FileIcon symbol={it.symbol as SymbolId} size={16} /> : it.icon ? <UiIcon name={it.icon} size={16} /> : null;
  else if (it.radio) lead = it.checked ? <span className="mi-dot" /> : null;
  else if (it.checked) lead = <UiIcon name="check" size={16} strokeWidth={2} />;

  const role = it.radio ? 'menuitemradio' : it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem';
  return (
    <div
      ref={(el) => p.setRef(i, el)}
      className="menu-item"
      role={role}
      aria-checked={it.checked}
      aria-disabled={it.disabled || undefined}
      aria-haspopup={it.submenu ? 'menu' : undefined}
      aria-expanded={it.submenu ? p.expanded : undefined}
      data-active={p.active || p.expanded ? 'true' : undefined}
      data-danger={it.danger ? 'true' : undefined}
      onPointerEnter={(e) => p.onHover(i, e.clientX, e.clientY)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => p.onActivate(i)}
    >
      {p.slot && <span className="mi-slot" data-checked={it.checked && glyph ? 'true' : undefined}>{lead}</span>}
      <span className="mi-label" dir="auto">
        {l.mn ? (
          <Fragment>
            {l.before}
            <span className="mi-mn">{l.mn}</span>
            {l.after}
          </Fragment>
        ) : (
          l.before
        )}
      </span>
      {p.showShortcuts && it.shortcut && <span className="mi-shortcut" dir="ltr">{it.shortcut}</span>}
      {it.submenu && <UiIcon name="chevron-right" size={16} className="mi-arrow" />}
    </div>
  );
});
