import { useDraggable, useDroppable } from '@dnd-kit/core';
import { ChevronRight, MoreHorizontal, Plus } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type { Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { ContextMenu } from '@/ui/ContextMenu';
import { cx } from '@/ui/cx';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { PageMenuItems } from './PageMenu';
import styles from './PageTree.module.css';
import { useTreeContext } from './treeContext';
import type { PageActions } from './usePageActions';

export interface PageTreeItemProps {
  page: Page;
  level: number; // 1-based (aria-level)
  posInSet: number;
  setSize: number;
  actions: PageActions;
}

const COLLAPSE_MS = 220;

/** Keeps children mounted while the collapse animation runs, then unmounts them. */
function useCollapse(expanded: boolean): { mounted: boolean; open: boolean } {
  const [mounted, setMounted] = useState(expanded);
  const [open, setOpen] = useState(expanded);
  useEffect(() => {
    if (expanded) {
      setMounted(true);
      // Two frames: the closed state must paint once so the grid-rows transition can run.
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setOpen(true));
      });
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
      };
    }
    setOpen(false);
    const timer = setTimeout(() => setMounted(false), COLLAPSE_MS);
    return () => clearTimeout(timer);
  }, [expanded]);
  return { mounted, open };
}

function RenameInput({
  page,
  onDone,
}: {
  page: Page;
  onDone: (title: string | null, refocus: boolean) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (title: string | null, refocus: boolean): void => {
    if (finished.current) return;
    finished.current = true;
    onDone(title, refocus);
  };

  return (
    <input
      ref={ref}
      className={styles['renameInput']}
      aria-label={t('tree.renameLabel')}
      defaultValue={page.title}
      onClick={(event) => event.stopPropagation()}
      onBlur={(event) => finish(event.currentTarget.value, false)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') finish(event.currentTarget.value, true);
        else if (event.key === 'Escape') finish(null, true);
      }}
    />
  );
}

export function PageTreeItem({ page, level, posInSet, setSize, actions }: PageTreeItemProps) {
  const t = useT();
  const ctx = useTreeContext();
  const children = ctx.childrenOf(page.id);
  const hasChildren = children.length > 0;
  const expanded = hasChildren && ctx.isExpanded(page.id);
  const { mounted, open } = useCollapse(expanded);

  const drag = useDraggable({ id: page.id });
  const drop = useDroppable({ id: page.id });
  const setRowRef = (node: HTMLDivElement | null): void => {
    drag.setNodeRef(node);
    drop.setNodeRef(node);
  };

  const isActive = ctx.activeId === page.id;
  const isRenaming = ctx.renamingId === page.id;
  const dropHere = ctx.drop?.id === page.id ? ctx.drop : null;
  const label = page.title.trim() ? page.title : t('page.untitled');

  // A click anywhere in this item's own row (not in a nested child item) opens the page.
  const ownsEvent = (event: MouseEvent | KeyboardEvent): boolean =>
    (event.target as HTMLElement).closest('[role="treeitem"]') === event.currentTarget;

  return (
    // Keyboard activation (Enter/Space/F2/arrows) is handled once by the parent tree's onKeyDown.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <div
      role="treeitem"
      className={styles['item']}
      data-page-id={page.id}
      aria-level={level}
      aria-posinset={posInSet}
      aria-setsize={setSize}
      aria-expanded={hasChildren ? expanded : undefined}
      aria-selected={isActive}
      aria-labelledby={`tree-label-${page.id}`}
      tabIndex={ctx.tabStopId === page.id ? 0 : -1}
      onFocus={(event) => {
        if (event.target === event.currentTarget) ctx.setTabStop(page.id);
      }}
      onClick={(event) => {
        if (!ownsEvent(event) || isRenaming) return;
        ctx.setTabStop(page.id);
        actions.open(page.id);
      }}
      onDoubleClick={(event) => {
        if (ownsEvent(event)) actions.rename(page.id);
      }}
      style={{ '--level': level - 1 } as CSSProperties}
    >
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div
            ref={setRowRef}
            className={cx(
              styles['row'],
              isActive && styles['rowActive'],
              ctx.dragId === page.id && styles['rowDragging'],
            )}
            data-drop={dropHere?.position}
            data-drop-invalid={dropHere && !dropHere.valid ? 'true' : undefined}
            {...drag.listeners}
          >
            {hasChildren ? (
              <button
                type="button"
                tabIndex={-1}
                className={styles['chevron']}
                data-expanded={expanded}
                aria-label={t('tree.toggle')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.toggle(page.id);
                }}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <span className={styles['chevronSpacer']} aria-hidden="true" />
            )}
            <span className={styles['icon']} aria-hidden="true">
              {page.icon ?? (page.kind === 'database' ? '🗂️' : '📄')}
            </span>
            {isRenaming ? (
              <RenameInput
                page={page}
                onDone={(title, refocus) => ctx.commitRename(page.id, title, refocus)}
              />
            ) : (
              <span
                id={`tree-label-${page.id}`}
                className={cx(styles['label'], !page.title.trim() && styles['untitled'])}
              >
                {label}
              </span>
            )}
            {isRenaming ? null : (
              <span
                className={styles['actions']}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <IconButton
                      label={t('sidebar.moreActions')}
                      size="sm"
                      tooltip={false}
                      tabIndex={-1}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </IconButton>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content>
                    <PageMenuItems page={page} kit={DropdownMenu} actions={actions} />
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
                <IconButton
                  label={t('sidebar.addChild')}
                  size="sm"
                  tooltip={false}
                  tabIndex={-1}
                  onClick={(event) => {
                    event.stopPropagation();
                    actions.create(page.id);
                  }}
                >
                  <Plus size={15} aria-hidden="true" />
                </IconButton>
              </span>
            )}
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Content label={label}>
          <PageMenuItems page={page} kit={ContextMenu} actions={actions} />
        </ContextMenu.Content>
      </ContextMenu.Root>

      {mounted && hasChildren ? (
        <div className={styles['collapse']} data-open={open}>
          <div role="group" className={styles['group']}>
            {children.map((child, i) => (
              <PageTreeItem
                key={child.id}
                page={child}
                level={level + 1}
                posInSet={i + 1}
                setSize={children.length}
                actions={actions}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
