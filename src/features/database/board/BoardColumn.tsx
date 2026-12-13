import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import * as RadioGroup from '@radix-ui/react-radio-group';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { ChevronsLeftRight, GripVertical, MoreHorizontal, Plus } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import type { BoardColumn as ColumnModel } from '@/core/database/board';
import { TONES } from '@/core/editor/tones';
import type { CardSize, Property, TonalColor } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import type { MessageKey } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import dbStyles from '../database.module.css';
import type { DbFormat } from '../format';
import { BoardCard, type CardActions, type MoveTarget } from './BoardCard';
import { columnDndId } from './boardDnd';
import { QuickAdd } from './QuickAdd';
import styles from './board.module.css';

/** Columns with more cards than this render only the visible window (plus the dragged card). */
export const VIRTUAL_THRESHOLD = 100;
const ESTIMATE: Record<CardSize, number> = { S: 52, M: 92, L: 132 };

export interface ColumnMenuActions {
  rename: (name: string) => void;
  recolor: (color: TonalColor) => void;
  move: (delta: -1 | 1) => void;
  toggleCollapse: () => void;
  hide: (() => void) | null;
}

export interface BoardColumnProps {
  column: ColumnModel;
  label: string;
  ids: readonly ID[];
  rowsById: ReadonlyMap<ID, Page>;
  /** Option columns of a select/status property can be renamed, recoloured and reordered. */
  editable: boolean;
  collapsed: boolean;
  position: { index: number; count: number };
  quickAddOpen: boolean;
  keyboardDrag: boolean;
  activeId: ID | null;
  tabStopId: ID | null;
  focusRequest: { id: ID; n: number } | null;
  cardProps: readonly Property[];
  size: CardSize;
  showCover: boolean;
  wrap: boolean;
  fmt: DbFormat;
  moveTargets: readonly MoveTarget[];
  actions: CardActions;
  menu: ColumnMenuActions;
  onQuickAddOpen: () => void;
  onQuickAdd: (title: string) => void;
  onQuickAddClose: () => void;
}

function ColumnMenu({
  column,
  label,
  editable,
  collapsed,
  position,
  menu,
}: Pick<BoardColumnProps, 'column' | 'label' | 'editable' | 'collapsed' | 'position' | 'menu'>) {
  const t = useT();
  const [name, setName] = useState(column.name ?? '');
  useEffect(() => setName(column.name ?? ''), [column.name]);
  const commit = (): void => {
    if (name.trim() === '') setName(column.name ?? '');
    else if (name.trim() !== column.name) menu.rename(name);
  };
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label={t('db.board.col.menu', { name: label })} size="sm" tooltip={false}>
          <MoreHorizontal size={14} aria-hidden="true" />
        </IconButton>
      </Popover.Trigger>
      <Popover.Content
        label={t('db.board.col.menu', { name: label })}
        className={dbStyles['popoverContent']}
      >
        <div className={dbStyles['panel']}>
          {editable ? (
            <>
              <label className={dbStyles['formRow']}>
                <span className={dbStyles['formLabel']}>{t('db.board.col.name')}</span>
                <input
                  className={dbStyles['panelInput']}
                  dir="auto"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onBlur={commit}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      commit();
                    }
                  }}
                />
              </label>
              <div className={dbStyles['formRow']}>
                <span className={dbStyles['formLabel']} id={`col-color-${column.key}`}>
                  {t('db.board.col.color')}
                </span>
                <RadioGroup.Root
                  className={dbStyles['tonePicker']}
                  style={{ paddingInlineStart: 0 }}
                  aria-labelledby={`col-color-${column.key}`}
                  value={column.color ?? 'gray'}
                  onValueChange={(value) => menu.recolor(value as TonalColor)}
                >
                  {TONES.map((tone) => (
                    <RadioGroup.Item
                      key={tone}
                      value={tone}
                      className={dbStyles['toneSwatch']}
                      data-tone={tone}
                      aria-label={t(`db.tone.${tone}` as MessageKey)}
                    >
                      <RadioGroup.Indicator className={dbStyles['toneCheck']} />
                    </RadioGroup.Item>
                  ))}
                </RadioGroup.Root>
              </div>
            </>
          ) : null}
          <div className={dbStyles['menuList']}>
            <button type="button" className={dbStyles['menuButton']} onClick={menu.toggleCollapse}>
              <ChevronsLeftRight size={14} aria-hidden="true" />
              {collapsed ? t('db.board.col.expand') : t('db.board.col.collapse')}
            </button>
            {editable ? (
              <>
                <button
                  type="button"
                  className={dbStyles['menuButton']}
                  disabled={position.index <= 0}
                  onClick={() => menu.move(-1)}
                >
                  {t('db.board.col.moveStart')}
                </button>
                <button
                  type="button"
                  className={dbStyles['menuButton']}
                  disabled={position.index >= position.count - 1}
                  onClick={() => menu.move(1)}
                >
                  {t('db.board.col.moveEnd')}
                </button>
              </>
            ) : null}
            {menu.hide ? (
              <button type="button" className={dbStyles['menuButton']} onClick={menu.hide}>
                {t('db.board.col.hide')}
              </button>
            ) : null}
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

interface CardListProps {
  ids: readonly ID[];
  bodyRef: RefObject<HTMLDivElement | null>;
  activeId: ID | null;
  focusRequest: BoardColumnProps['focusRequest'];
  size: CardSize;
  renderCard: (index: number) => ReactNode;
}

/** Windowed list: positions cards absolutely; the dragged card's index is always kept mounted. */
function VirtualCards({ ids, bodyRef, activeId, focusRequest, size, renderCard }: CardListProps) {
  const activeIndex = activeId === null ? -1 : ids.indexOf(activeId);
  const virtualizer = useVirtualizer({
    count: ids.length,
    getScrollElement: () => bodyRef.current,
    estimateSize: () => ESTIMATE[size],
    overscan: 8,
    getItemKey: (index) => ids[index] ?? index,
    rangeExtractor: (range) => {
      const base = defaultRangeExtractor(range);
      if (activeIndex >= 0 && !base.includes(activeIndex)) {
        base.push(activeIndex);
        base.sort((a, b) => a - b);
      }
      return base;
    },
  });
  useEffect(() => {
    if (!focusRequest) return;
    const index = ids.indexOf(focusRequest.id);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'auto' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new focus request scrolls
  }, [focusRequest]);
  return (
    <div className={styles['virtualSpace']} style={{ blockSize: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((item) => (
        <div
          key={item.key}
          data-index={item.index}
          ref={virtualizer.measureElement}
          className={styles['virtualItem']}
          style={{ insetBlockStart: item.start }}
        >
          {renderCard(item.index)}
        </div>
      ))}
    </div>
  );
}

export function BoardColumn(props: BoardColumnProps) {
  const {
    column,
    label,
    ids,
    rowsById,
    editable,
    collapsed,
    position,
    quickAddOpen,
    keyboardDrag,
    activeId,
    tabStopId,
    focusRequest,
    cardProps,
    size,
    showCover,
    wrap,
    fmt,
    moveTargets,
    actions,
    menu,
  } = props;
  const t = useT();
  const bodyRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({
      id: columnDndId(column.key),
      data: { type: 'column', key: column.key },
      // Every column receives cards; only option columns can themselves be dragged.
      disabled: { draggable: !editable, droppable: false },
    });
  const { onKeyDown: _ignoredKeyboard, ...pointerListeners } = listeners ?? {};
  void _ignoredKeyboard; // column reordering by keyboard lives in the column menu (documented)
  const virtual = ids.length > VIRTUAL_THRESHOLD;
  const addedCount = ids.length;

  // Keep the newest card visible while quick-adding, and give focus back to the "add" button after.
  useEffect(() => {
    if (quickAddOpen) {
      wasOpen.current = true;
      const body = bodyRef.current;
      if (body) body.scrollTop = body.scrollHeight;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      addRef.current?.focus();
    }
  }, [quickAddOpen, addedCount]);

  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition };
  const listLabel = t('db.board.column.label', { name: label, count: ids.length });

  const renderCard = (index: number): ReactNode => {
    const id = ids[index];
    const row = id === undefined ? undefined : rowsById.get(id);
    if (!row) return null;
    return (
      <BoardCard
        key={row.id}
        row={row}
        props={cardProps}
        size={size}
        showCover={showCover}
        wrap={wrap}
        fmt={fmt}
        columnKey={column.key}
        columnName={label}
        index={index}
        total={ids.length}
        tabStop={tabStopId === row.id}
        keyboardDrag={keyboardDrag}
        moveTargets={moveTargets}
        actions={actions}
      />
    );
  };

  if (collapsed) {
    return (
      <div
        ref={setNodeRef}
        role="listitem"
        aria-label={listLabel}
        className={styles['column']}
        data-collapsed="true"
        data-column-key={column.key}
        style={style}
      >
        <button
          type="button"
          className={styles['collapsedButton']}
          aria-expanded="false"
          aria-label={t('db.board.col.expandLabel', { name: label, count: ids.length })}
          onClick={menu.toggleCollapse}
        >
          <span className={styles['dot']} data-tone={column.color ?? 'none'} aria-hidden="true" />
          <span className={styles['collapsedName']} dir="auto">
            {label}
          </span>
          <span className={styles['count']}>{ids.length}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      role="listitem"
      aria-label={listLabel}
      className={styles['column']}
      data-column-key={column.key}
      data-dragging={isDragging || undefined}
      style={style}
    >
      <div className={styles['columnHeader']}>
        {editable ? (
          <span
            ref={setActivatorNodeRef}
            className={styles['grip']}
            title={t('db.board.col.drag', { name: label })}
            aria-hidden="true"
            {...pointerListeners}
          >
            <GripVertical size={14} />
          </span>
        ) : null}
        <span className={styles['dot']} data-tone={column.color ?? 'none'} aria-hidden="true" />
        <span className={styles['columnName']} dir="auto">
          {label}
        </span>
        <span className={styles['count']} aria-hidden="true">
          {ids.length}
        </span>
        <ColumnMenu
          column={column}
          label={label}
          editable={editable}
          collapsed={collapsed}
          position={position}
          menu={menu}
        />
        <IconButton
          label={t('db.board.addCardIn', { column: label })}
          size="sm"
          tooltip={false}
          onClick={props.onQuickAddOpen}
        >
          <Plus size={14} aria-hidden="true" />
        </IconButton>
      </div>
      <div
        ref={bodyRef}
        role="list"
        aria-label={listLabel}
        className={styles['cards']}
        data-virtual={virtual || undefined}
      >
        <SortableContext
          id={columnDndId(column.key)}
          items={ids as ID[]}
          strategy={keyboardDrag ? () => null : verticalListSortingStrategy}
        >
          {virtual ? (
            <VirtualCards
              ids={ids}
              bodyRef={bodyRef}
              activeId={activeId}
              focusRequest={focusRequest}
              size={size}
              renderCard={renderCard}
            />
          ) : (
            ids.map((_, index) => renderCard(index))
          )}
        </SortableContext>
      </div>
      <div className={styles['columnFooter']}>
        {quickAddOpen ? (
          <QuickAdd columnLabel={label} onAdd={props.onQuickAdd} onClose={props.onQuickAddClose} />
        ) : (
          <button
            ref={addRef}
            type="button"
            className={styles['addCard']}
            aria-label={t('db.board.addCardIn', { column: label })}
            onClick={props.onQuickAddOpen}
          >
            <Plus size={14} aria-hidden="true" />
            {t('db.board.addCard')}
          </button>
        )}
      </div>
    </div>
  );
}
