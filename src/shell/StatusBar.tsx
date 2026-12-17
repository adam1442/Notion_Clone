import { useMemo, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { APP_NAME } from '@/app/brand';
import { useWorkspace } from '@/state/workspace.store';
import { showContextMenu } from '@/ui/contextMenu';
import { useStatusBarRegistry } from './statusBarWidgets';

export interface StatusTextProps {
  children: ReactNode;
  tooltip?: string;
  onClick?(e: ReactMouseEvent<HTMLElement>): void;
  onContextMenu?(e: ReactMouseEvent<HTMLElement>): void;
}

/** Standard status bar cell. Clickable when `onClick` is provided. */
export function StatusText({ children, tooltip, onClick, onContextMenu }: StatusTextProps) {
  if (!onClick) {
    return (
      <span className="status-item" data-tooltip={tooltip} data-tooltip-side="top" onContextMenu={onContextMenu}>
        {children}
      </span>
    );
  }
  return (
    <button className="status-item status-btn" data-tooltip={tooltip} data-tooltip-side="top" onClick={onClick} onContextMenu={onContextMenu}>
      {children}
    </button>
  );
}

export function StatusBar() {
  const name = useWorkspace((s) => s.name);
  const entry = useWorkspace((s) => s.entryFile);
  const items = useStatusBarRegistry((s) => s.items);
  const hidden = useStatusBarRegistry((s) => s.hidden);
  const toggleHidden = useStatusBarRegistry((s) => s.toggleHidden);

  const visible = useMemo(() => items.filter((w) => !hidden.has(w.id)), [items, hidden]);
  const left = visible.filter((w) => w.align === 'left');
  const right = visible.filter((w) => w.align === 'right');
  const crumbs = name ? [name, ...(entry ? [entry.slice(entry.lastIndexOf('/') + 1)] : [])] : [APP_NAME];

  return (
    <footer
      className="statusbar"
      onContextMenu={(e) =>
        showContextMenu(
          e,
          items.map((w) => ({ id: w.id, label: w.title, checked: !hidden.has(w.id), run: () => toggleHidden(w.id) })),
        )
      }
    >
      <div className="status-crumbs">
        {crumbs.map((c, i) => (
          <span key={`${c}-${i}`} className="crumb">
            {i > 0 && <span className="crumb-sep">›</span>}
            {c}
          </span>
        ))}
      </div>
      {left.map((w) => <w.component key={w.id} />)}
      <span className="tw-spacer" />
      {right.map((w) => <w.component key={w.id} />)}
    </footer>
  );
}
