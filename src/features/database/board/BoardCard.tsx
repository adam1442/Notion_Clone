/* eslint-disable jsx-a11y/no-static-element-interactions -- the card is an ARIA list item with a roving tabindex (role/tabIndex are supplied through dnd-kit's `attributes`, which the linter cannot see); it owns the arrow/Enter/Space keys of that pattern. */
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Copy, ExternalLink, MoreHorizontal, MoveRight, Trash2 } from 'lucide-react';
import { memo, useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';
import type { CardSize, Property } from '@/core/model/database';
import type { ID, Page, PropValue } from '@/core/model/types';
import { findFirstImage } from '@/core/editor/docQuery';
import { getCellValue, isEmptyValue } from '@/core/query/values';
import { useDirection, useT } from '@/i18n/useT';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { CellDisplay } from '../CellDisplay';
import type { DbFormat } from '../format';
import { PROP_ICONS } from '../propIcons';
import { CardCover } from './CardCover';
import { keyToStep } from './boardDnd';
import type { CardStep } from '@/core/database/board';
import styles from './board.module.css';

export interface CardActions {
  open: (id: ID) => void;
  setTabStop: (id: ID) => void;
  /** Plain arrow keys: move focus. `home`/`end` jump inside the column. */
  focusStep: (id: ID, step: CardStep | 'home' | 'end') => void;
  moveTo: (id: ID, columnKey: string) => void;
  duplicate: (id: ID) => void;
  remove: (id: ID) => void;
  toggle: (id: ID, propId: ID, checked: boolean) => void;
}

export interface MoveTarget {
  key: string;
  label: string;
}

export interface CardBodyProps {
  row: Page;
  props: readonly Property[];
  size: CardSize;
  showCover: boolean;
  wrap: boolean;
  fmt: DbFormat;
  onToggle?: (propId: ID, checked: boolean) => void;
}

function hasValue(prop: Property, value: PropValue): boolean {
  return prop.type === 'checkbox' || !isEmptyValue(value);
}

/** The visual content of a card, shared by the card itself and the drag overlay. */
export function CardBody({ row, props, size, showCover, wrap, fmt, onToggle }: CardBodyProps) {
  const t = useT();
  const title = row.title.trim();
  const shown = props.filter((prop) => hasValue(prop, getCellValue(row, prop)));
  return (
    <>
      {showCover && size !== 'S' && findFirstImage(row.content) ? <CardCover row={row} /> : null}
      <span className={styles['cardTitle']} dir="auto" data-wrap={wrap || undefined}>
        {title === '' ? (
          <span className={styles['untitled']}>{t('db.board.untitled')}</span>
        ) : (
          title
        )}
      </span>
      {shown.length > 0 && size !== 'S' ? (
        <span className={styles['cardProps']}>
          {shown.map((prop) => {
            const Icon = PROP_ICONS[prop.type];
            const plain =
              prop.type !== 'select' && prop.type !== 'status' && prop.type !== 'multiSelect';
            return (
              <span key={prop.id} className={styles['cardProp']} data-type={prop.type}>
                <span className="sr-only">{`${prop.name}, `}</span>
                {plain && prop.type !== 'checkbox' ? (
                  <Icon size={12} aria-hidden="true" className={styles['cardPropIcon']} />
                ) : null}
                <CellDisplay
                  prop={prop}
                  value={getCellValue(row, prop)}
                  rowTitle={row.title}
                  fmt={fmt}
                  wrap={wrap}
                  {...(onToggle
                    ? { onToggle: (checked: boolean) => onToggle(prop.id, checked) }
                    : {})}
                />
              </span>
            );
          })}
        </span>
      ) : null}
    </>
  );
}

export interface BoardCardProps extends Omit<CardBodyProps, 'onToggle'> {
  columnKey: string;
  columnName: string;
  index: number;
  total: number;
  /** Exactly one card per board is in the tab order (roving tabindex). */
  tabStop: boolean;
  /** A card is being moved with the keyboard: arrows belong to the drag, not to focus movement. */
  keyboardDrag: boolean;
  moveTargets: readonly MoveTarget[];
  actions: CardActions;
}

/** Sortable, focusable board card (role listitem). Memoised: a drag re-renders only what moved. */
export const BoardCard = memo(function BoardCard({
  row,
  props,
  size,
  showCover,
  wrap,
  fmt,
  columnKey,
  columnName,
  index,
  total,
  tabStop,
  keyboardDrag,
  moveTargets,
  actions,
}: BoardCardProps) {
  const t = useT();
  const rtl = useDirection() === 'rtl';
  const [menuOpen, setMenuOpen] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id,
    data: { type: 'card', columnKey },
    attributes: {
      role: 'listitem',
      tabIndex: tabStop ? 0 : -1,
      roleDescription: t('db.board.card.roledescription'),
    },
  });
  const title = row.title.trim() === '' ? t('db.board.untitled') : row.title;

  // Menus render in a portal but React events still bubble to the card: only react to events that
  // really happened inside the card element.
  const inside = (event: SyntheticEvent): boolean =>
    event.currentTarget instanceof Node && event.target instanceof Node
      ? event.currentTarget.contains(event.target)
      : false;

  const { onKeyDown: dndKeyDown, onMouseDown, onTouchStart, ...rest } = listeners ?? {};

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || keyboardDrag) return;
    if (event.key === 'Enter' && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      actions.open(row.id);
      return;
    }
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      setMenuOpen(true);
      return;
    }
    if (!event.altKey && !event.ctrlKey && !event.metaKey) {
      const step = keyToStep(event.code, rtl);
      const jump = event.key === 'Home' ? 'home' : event.key === 'End' ? 'end' : null;
      if (step || jump) {
        event.preventDefault();
        actions.focusStep(row.id, step ?? (jump as 'home' | 'end'));
        return;
      }
    }
    dndKeyDown?.(event);
  };

  const stop = (event: SyntheticEvent): void => event.stopPropagation();

  return (
    <div
      {...attributes}
      {...rest}
      ref={setNodeRef}
      className={styles['card']}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-card-id={row.id}
      data-size={size}
      data-dragging={isDragging || undefined}
      aria-label={t('db.board.card.label', {
        title,
        column: columnName,
        position: index + 1,
        total,
      })}
      aria-posinset={index + 1}
      aria-setsize={total}
      onKeyDown={onKeyDown}
      onMouseDown={(event: MouseEvent<HTMLDivElement>) => inside(event) && onMouseDown?.(event)}
      onTouchStart={(event) => inside(event) && onTouchStart?.(event)}
      onFocus={(event) => event.target === event.currentTarget && actions.setTabStop(row.id)}
      onClick={(event) => inside(event) && actions.open(row.id)}
      onContextMenu={(event) => {
        if (!inside(event)) return;
        // Touch long-press fires contextmenu too; it must not fight the long-press drag.
        event.preventDefault();
        if ((event.nativeEvent as { pointerType?: string }).pointerType !== 'touch')
          setMenuOpen(true);
      }}
    >
      <CardBody
        row={row}
        props={props}
        size={size}
        showCover={showCover}
        wrap={wrap}
        fmt={fmt}
        onToggle={(propId, checked) => actions.toggle(row.id, propId, checked)}
      />
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={styles['cardMenu']}
            tabIndex={-1}
            aria-label={t('db.board.card.menu', { title })}
            onClick={stop}
            onKeyDown={stop}
            onMouseDown={stop}
            onTouchStart={stop}
          >
            <MoreHorizontal size={14} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item
            icon={<ExternalLink size={14} />}
            onSelect={() => actions.open(row.id)}
          >
            {t('db.board.card.open')}
          </DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger icon={<MoveRight size={14} className="flip-rtl" />}>
              {t('db.board.card.moveTo')}
            </DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Label>{t('db.board.card.moveToTitle', { title })}</DropdownMenu.Label>
              {moveTargets.map((target) => (
                <DropdownMenu.Item
                  key={target.key}
                  disabled={target.key === columnKey}
                  onSelect={() => actions.moveTo(row.id, target.key)}
                >
                  {target.key === columnKey
                    ? t('db.board.card.current', { name: target.label })
                    : target.label}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
          <DropdownMenu.Item icon={<Copy size={14} />} onSelect={() => actions.duplicate(row.id)}>
            {t('db.board.card.duplicate')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item
            tone="danger"
            icon={<Trash2 size={14} />}
            onSelect={() => actions.remove(row.id)}
          >
            {t('db.board.card.delete')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
});
