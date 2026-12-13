import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  locate,
  neighbourCard,
  placeCard,
  stepCard,
  type BoardColumn as ColumnModel,
  type BoardItems,
  type Slot,
} from '@/core/database/board';
import type { Property } from '@/core/model/database';
import type { ID } from '@/core/model/types';
import { useDirection, useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Button } from '@/ui/Button';
import { columnLabel } from '../groupLabel';
import { useDbFormat } from '../format';
import type { DatabaseController } from '../useDatabase';
import { useGroups } from '../useGroups';
import { CardBody, type CardActions, type MoveTarget } from './BoardCard';
import { BoardColumn, type ColumnMenuActions } from './BoardColumn';
import {
  columnDndId,
  columnKeyFromDndId,
  createCollisionDetection,
  isColumnDndId,
  keyToStep,
  sameIds,
} from './boardDnd';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import styles from './board.module.css';

export interface BoardViewProps {
  ctrl: DatabaseController;
  onOpenRow: (id: ID) => void;
  /** Incremented by the toolbar's "New" button: opens the quick-add in the first open column. */
  newRequest: number;
}

interface DragState {
  kind: 'card' | 'column';
  activeId: ID;
  mode: 'pointer' | 'keyboard';
  /** Live model while dragging: cards already sit where they would land. */
  items: BoardItems;
  origin: Slot | null;
}

const SILENT: Announcements = {
  // Announcements are made by the board itself (they need the live model and the column names);
  // dnd-kit's built-in live region stays quiet so nothing is read twice.
  onDragStart: () => undefined,
  onDragMove: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

const CARD_GAP = 8;

function BoardGlyph() {
  return (
    <svg viewBox="0 0 96 64" width="96" height="64" aria-hidden="true" className={styles['glyph']}>
      {[8, 36, 64].map((x, i) => (
        <g key={x}>
          <rect x={x} y="6" width="24" height="52" rx="5" className={styles['glyphColumn']} />
          <rect x={x + 4} y="12" width="16" height="8" rx="2" className={styles['glyphCard']} />
          {i < 2 ? (
            <rect x={x + 4} y="24" width="16" height="8" rx="2" className={styles['glyphCard']} />
          ) : null}
        </g>
      ))}
    </svg>
  );
}

function AddColumn({ onAdd }: { onAdd: (name: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = (): void => {
    setOpen(false);
    setName('');
    requestAnimationFrame(() => buttonRef.current?.focus());
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (name.trim() === '') return;
    onAdd(name);
    close();
  };
  if (!open) {
    return (
      <button
        ref={buttonRef}
        type="button"
        className={styles['addColumn']}
        onClick={() => setOpen(true)}
      >
        <Plus size={14} aria-hidden="true" />
        {t('db.board.addColumn')}
      </button>
    );
  }
  return (
    <form className={styles['addColumnForm']} onSubmit={submit}>
      <input
        className={styles['quickAddInput']}
        dir="auto"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just pressed "Add column"
        autoFocus
        value={name}
        aria-label={t('db.board.addColumn.label')}
        placeholder={t('db.board.addColumn.placeholder')}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      />
      <Button size="sm" variant="primary" type="submit">
        {t('db.board.addColumn.submit')}
      </Button>
    </form>
  );
}

/**
 * Kanban board. Cards are grouped into columns by a select/status/checkbox/date property.
 *
 * Drag model: while a card is dragged the board keeps a *live copy* of the card ids per column
 * (`drag.items`) and moves the card there as the pointer crosses columns; the store is written
 * exactly once, on drop, as one undoable `moveCard`. Pointer moves use dnd-kit geometry;
 * keyboard moves never touch geometry: the custom coordinate getter applies `stepCard` to the
 * model (so a move is deterministic, announced, and testable without a layout engine) and only
 * returns coordinates so the overlay and the scroll position follow.
 */
export function BoardView({ ctrl, onOpenRow, newRequest }: BoardViewProps) {
  const t = useT();
  const fmt = useDbFormat();
  const rtl = useDirection() === 'rtl';
  const announce = useUiStore((s) => s.announce);
  const reducedMotion = usePrefersReducedMotion();
  const groups = useGroups(ctrl);
  const { prop, columns, bucket, collapsed } = groups;
  const config = ctrl.view.boardConfig;
  const size = config?.cardSize ?? 'M';
  const rootRef = useRef<HTMLDivElement>(null);

  const rowsById = useMemo(() => new Map(ctrl.rows.map((row) => [row.id, row])), [ctrl.rows]);
  const derived = useMemo<BoardItems>(
    () => Object.fromEntries(columns.map((c) => [c.key, c.rows.map((row) => row.id)])),
    [columns],
  );
  const labels = useMemo(
    () => new Map(columns.map((c) => [c.key, columnLabel(c, bucket, t, fmt)])),
    [columns, bucket, t, fmt],
  );
  const cardProps = useMemo<Property[]>(
    () =>
      (config?.cardProps ?? [])
        .map((id) => ctrl.meta.properties.find((p) => p.id === id))
        .filter((p): p is Property => p !== undefined && p.type !== 'title' && p.id !== prop?.id),
    [config?.cardProps, ctrl.meta.properties, prop?.id],
  );
  const moveTargets = useMemo<MoveTarget[]>(
    () => columns.map((c) => ({ key: c.key, label: labels.get(c.key) ?? '' })),
    [columns, labels],
  );

  const [drag, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const setDrag = useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDragState(next);
  }, []);
  const [quickAddKey, setQuickAddKey] = useState<string | null>(null);
  const [tabStop, setTabStopState] = useState<ID | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: ID; n: number } | null>(null);

  const items = drag?.items ?? derived;
  const keyboardDrag = drag?.mode === 'keyboard' && drag.kind === 'card';
  const firstCardId = useMemo(
    () => columns.map((c) => c.rows[0]?.id).find((id) => id !== undefined) ?? null,
    [columns],
  );
  const effectiveTabStop =
    tabStop !== null && rowsById.has(tabStop) && !collapsedOwner(tabStop) ? tabStop : firstCardId;
  function collapsedOwner(id: ID): boolean {
    const at = locate(derived, id);
    return at ? collapsed.has(at.columnKey) : true;
  }

  /** Latest values for callbacks that must keep a stable identity (dnd sensors, memoised cards). */
  const live = useRef({
    ctrl,
    derived,
    labels,
    rowsById,
    collapsed,
    columns,
    rtl,
    t,
    onOpenRow,
    announce,
  });
  live.current = {
    ctrl,
    derived,
    labels,
    rowsById,
    collapsed,
    columns,
    rtl,
    t,
    onOpenRow,
    announce,
  };
  const receivable = (): string[] =>
    live.current.columns.filter((c) => !live.current.collapsed.has(c.key)).map((c) => c.key);
  const titleOf = (id: ID): string => {
    const title = live.current.rowsById.get(id)?.title.trim() ?? '';
    return title === '' ? live.current.t('db.board.untitled') : title;
  };
  const where = (all: BoardItems, id: ID): { column: string; position: number; total: number } => {
    const slot = locate(all, id);
    return {
      column: slot ? (live.current.labels.get(slot.columnKey) ?? '') : '',
      position: slot ? slot.index + 1 : 0,
      total: slot ? (all[slot.columnKey]?.length ?? 0) : 0,
    };
  };

  const focusCard = useCallback((id: ID) => {
    setTabStopState(id);
    setFocusRequest((previous) => ({ id, n: (previous?.n ?? 0) + 1 }));
    let tries = 0;
    const tick = (): void => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-card-id="${id}"]`);
      if (el) el.focus();
      else if (tries++ < 30) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, []);

  // ---- card actions (stable identity; read the latest state through `live`)
  const actions = useMemo<CardActions>(
    () => ({
      open: (id) => live.current.onOpenRow(id),
      setTabStop: setTabStopState,
      focusStep: (id, step) => {
        const { derived: all } = live.current;
        let target: ID | null = null;
        if (step === 'home' || step === 'end') {
          const at = locate(all, id);
          const ids = at ? (all[at.columnKey] ?? []) : [];
          target = (step === 'home' ? ids[0] : ids[ids.length - 1]) ?? null;
        } else {
          target = neighbourCard(all, receivable(), id, step);
        }
        if (target) focusCard(target);
      },
      moveTo: (id, columnKey) => {
        const { ctrl: c, derived: all, columns: cols } = live.current;
        const column = cols.find((col) => col.key === columnKey);
        if (!column) return;
        const ids = [...(all[columnKey] ?? []).filter((x) => x !== id), id];
        c.moveCard(id, column, ids);
        const total = ids.length;
        live.current.announce(
          live.current.t('db.board.announce.moved', {
            name: titleOf(id),
            column: live.current.labels.get(columnKey) ?? '',
            position: total,
            total,
          }),
        );
        focusCard(id);
      },
      duplicate: (id) => live.current.ctrl.duplicateRows([id]),
      remove: (id) => live.current.ctrl.deleteRows([id]),
      toggle: (id, propId, checked) => live.current.ctrl.setCell(id, propId, checked),
    }),
    [focusCard],
  );

  // ---- dnd
  const coordinateGetter = useCallback<KeyboardCoordinateGetter>(
    (event, { active, context, currentCoordinates }) => {
      const state = dragRef.current;
      const step = keyToStep(event.code, live.current.rtl);
      if (!step || !active || !state || state.kind !== 'card') return undefined;
      event.preventDefault();
      const id = String(active);
      const before = locate(state.items, id);
      const result = stepCard(state.items, receivable(), id, step);
      if (!before || !result) return undefined; // already at the edge: stay put

      setDrag({ ...state, items: result.items });
      const tt = live.current.t;
      live.current.announce(
        tt('db.board.announce.moved', {
          name: titleOf(id),
          column: live.current.labels.get(result.columnKey) ?? '',
          position: result.index + 1,
          total: result.items[result.columnKey]?.length ?? 0,
        }),
      );
      requestAnimationFrame(() =>
        rootRef.current
          ?.querySelector(`[data-card-id="${id}"]`)
          ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }),
      );

      // Coordinates only drive the overlay position: deltas from sizes, never from live hit-testing.
      if (step === 'up' || step === 'down') {
        const neighbour =
          state.items[before.columnKey]?.[before.index + (step === 'down' ? 1 : -1)];
        const height = (neighbour ? context.droppableRects.get(neighbour)?.height : undefined) ?? 1;
        const dy = (height + CARD_GAP) * (step === 'down' ? 1 : -1);
        return { x: currentCoordinates.x, y: currentCoordinates.y + dy };
      }
      const from = context.droppableRects.get(columnDndId(before.columnKey));
      const to = context.droppableRects.get(columnDndId(result.columnKey));
      const dx = from && to ? to.left - from.left : step === 'nextColumn' ? 1 : -1;
      return { x: currentCoordinates.x + dx, y: currentCoordinates.y };
    },
    [setDrag],
  );
  const keyboardOptions = useMemo(() => ({ coordinateGetter }), [coordinateGetter]);
  const sensors = useSensors(
    // Mouse: a short drag starts it, so clicks still open cards. Touch: long-press, so scrolling
    // the board with a finger is never hijacked. Keyboard: Space/Enter, see `coordinateGetter`.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, keyboardOptions),
  );
  const collisionDetection = useMemo(
    () =>
      createCollisionDetection({
        items: () => dragRef.current?.items ?? live.current.derived,
        keyboard: () => dragRef.current?.mode === 'keyboard',
      }),
    [],
  );

  const handleDragStart = (event: DragStartEvent): void => {
    const id = String(event.active.id);
    if (event.active.data.current?.['type'] === 'column') {
      setDrag({ kind: 'column', activeId: id, mode: 'pointer', items: derived, origin: null });
      return;
    }
    const mode = event.activatorEvent.type === 'keydown' ? 'keyboard' : 'pointer';
    setDrag({ kind: 'card', activeId: id, mode, items: derived, origin: locate(derived, id) });
    setTabStopState(id);
    if (mode === 'keyboard') {
      const at = where(derived, id);
      announce(t('db.board.announce.picked', { name: titleOf(id), ...at }));
    }
  };

  const handleDragOver = (event: DragOverEvent): void => {
    const state = dragRef.current;
    const { active, over } = event;
    if (!state || state.kind !== 'card' || state.mode !== 'pointer' || !over) return;
    const id = String(active.id);
    const from = locate(state.items, id);
    if (!from) return;
    const overId = String(over.id);
    const toKey = isColumnDndId(overId)
      ? columnKeyFromDndId(overId)
      : locate(state.items, overId)?.columnKey;
    if (toKey === undefined || toKey === from.columnKey) return; // same column: sortable transforms preview it
    const target = (state.items[toKey] ?? []).filter((x) => x !== id);
    let index = target.length;
    if (!isColumnDndId(overId)) {
      const overIndex = target.indexOf(overId);
      const translated = active.rect.current.translated;
      const below =
        translated !== null &&
        translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
      index = overIndex + (below ? 1 : 0);
    }
    setDrag({ ...state, items: placeCard(state.items, id, toKey, index) });
  };

  const commitCard = (id: ID, final: BoardItems): void => {
    const slot = locate(final, id);
    const column = slot ? columns.find((c) => c.key === slot.columnKey) : undefined;
    if (!slot || !column) return;
    const ids = final[slot.columnKey] ?? [];
    const origin = locate(derived, id);
    if (origin?.columnKey === slot.columnKey && sameIds(derived[slot.columnKey], ids)) return;
    ctrl.moveCard(id, column, ids);
  };

  const handleDragEnd = (event: DragEndEvent): void => {
    const state = dragRef.current;
    setDrag(null);
    if (!state) return;
    const id = state.activeId;
    if (state.kind === 'column') {
      finishColumnDrag(event);
      return;
    }
    let final = state.items;
    if (state.mode === 'pointer') {
      if (!event.over) {
        focusCard(id);
        return; // dropped outside any column: nothing changes
      }
      const overId = String(event.over.id);
      const slot = locate(final, id);
      const overSlot = isColumnDndId(overId) ? null : locate(final, overId);
      if (
        slot &&
        overSlot &&
        overSlot.columnKey === slot.columnKey &&
        overSlot.index !== slot.index
      ) {
        final = placeCard(final, id, slot.columnKey, overSlot.index);
      }
    }
    commitCard(id, final);
    const at = where(final, id);
    announce(
      ctrl.view.sorts.length > 0
        ? t('db.board.announce.droppedSorted', { name: titleOf(id), column: at.column })
        : t('db.board.announce.dropped', { name: titleOf(id), ...at }),
    );
    focusCard(id);
  };

  const handleDragCancel = (): void => {
    const state = dragRef.current;
    setDrag(null);
    if (!state || state.kind !== 'card') return;
    announce(
      t('db.board.announce.cancelled', {
        name: titleOf(state.activeId),
        ...where(derived, state.activeId),
      }),
    );
    focusCard(state.activeId);
  };

  const optionKeys = (): string[] => columns.filter((c) => c.kind === 'option').map((c) => c.key);
  const moveOptionColumn = (key: string, to: number): void => {
    const keys = optionKeys();
    const from = keys.indexOf(key);
    if (from < 0 || to < 0 || to >= keys.length || from === to) return;
    ctrl.reorderOptions(arrayMove(keys, from, to));
    announce(
      t('db.board.announce.columnMoved', {
        name: labels.get(key) ?? '',
        position: to + 1,
        total: keys.length,
      }),
    );
  };

  function finishColumnDrag(event: DragEndEvent): void {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const keys = columns.map((c) => c.key);
    const from = keys.indexOf(columnKeyFromDndId(active.id));
    const to = keys.indexOf(columnKeyFromDndId(over.id));
    if (from < 0 || to < 0) return;
    const moved = arrayMove(keys, from, to).filter(
      (k) => columns.find((c) => c.key === k)?.kind === 'option',
    );
    const key = columnKeyFromDndId(active.id);
    ctrl.reorderOptions(moved);
    announce(
      t('db.board.announce.columnMoved', {
        name: labels.get(key) ?? '',
        position: moved.indexOf(key) + 1,
        total: moved.length,
      }),
    );
  }

  const toggleCollapsed = (key: string): void => {
    const next = new Set(collapsed);
    const nowCollapsed = !next.has(key);
    if (nowCollapsed) next.add(key);
    else next.delete(key);
    ctrl.setBoardConfig({ collapsed: [...next] }, 'db.cmd.collapseColumn');
    announce(
      t(nowCollapsed ? 'db.board.announce.collapsed' : 'db.board.announce.expanded', {
        name: labels.get(key) ?? '',
      }),
    );
  };

  const menuFor = (column: ColumnModel): ColumnMenuActions => ({
    rename: (name) => column.optionId && ctrl.updateOption(column.optionId, { name }),
    recolor: (color) => column.optionId && ctrl.updateOption(column.optionId, { color }),
    move: (delta) => moveOptionColumn(column.key, optionKeys().indexOf(column.key) + delta),
    toggleCollapse: () => toggleCollapsed(column.key),
    hide: column.kind === 'none' ? () => ctrl.setBoardConfig({ hideNoValue: true }) : null,
  });

  const addToColumn = (column: ColumnModel, title: string): void => {
    const id = ctrl.addCard(column, title, column.rows);
    if (id) {
      announce(
        t('db.board.announce.cardAdded', { name: title, column: labels.get(column.key) ?? '' }),
      );
    }
  };

  // The toolbar's "New" button opens the composer of the first column that is not collapsed.
  const seenRequest = useRef(newRequest);
  useEffect(() => {
    if (seenRequest.current === newRequest) return;
    seenRequest.current = newRequest;
    const first = columns.find((c) => !collapsed.has(c.key));
    if (first) setQuickAddKey(first.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the request counter only
  }, [newRequest]);

  // ---- empty states
  if (!prop) {
    const candidates = ctrl.meta.properties.filter(
      (p) =>
        p.type === 'select' || p.type === 'status' || p.type === 'checkbox' || p.type === 'date',
    );
    return (
      <div className={styles['empty']} role="group" aria-label={t('db.board.empty.noGroup.title')}>
        <BoardGlyph />
        <p className={styles['emptyTitle']}>{t('db.board.empty.noGroup.title')}</p>
        <p className={styles['emptyBody']}>{t('db.board.empty.noGroup.body')}</p>
        <div className={styles['emptyActions']}>
          {candidates.map((p) => (
            <Button key={p.id} variant="secondary" size="sm" onClick={() => ctrl.setGroupBy(p.id)}>
              {t('db.board.empty.pick', { name: p.name })}
            </Button>
          ))}
          <Button variant="primary" size="sm" onClick={ctrl.createStatusAndGroup}>
            {t('db.board.empty.create')}
          </Button>
        </div>
      </div>
    );
  }

  const noRows = ctrl.liveRows.length === 0;
  const filteredOut = !noRows && ctrl.rows.length === 0;
  const canAddColumn = prop.type === 'select' || prop.type === 'status';
  const activeRow = drag?.kind === 'card' ? rowsById.get(drag.activeId) : undefined;
  const activeColumn =
    drag?.kind === 'column' ? columns.find((c) => columnDndId(c.key) === drag.activeId) : undefined;
  const optionColumnCount = optionKeys().length;

  return (
    <div ref={rootRef} className={styles['board']} data-size={size}>
      {noRows ? (
        <div className={styles['banner']}>
          <BoardGlyph />
          <div className={styles['bannerText']}>
            <p className={styles['emptyTitle']}>{t('db.board.empty.rows.title')}</p>
            <p className={styles['emptyBody']}>{t('db.board.empty.rows.body')}</p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              const first = columns.find((c) => !collapsed.has(c.key));
              if (first) setQuickAddKey(first.key);
            }}
          >
            <Plus size={14} aria-hidden="true" />
            {t('db.board.addCard')}
          </Button>
        </div>
      ) : null}
      {filteredOut ? (
        <div className={styles['banner']}>
          <BoardGlyph />
          <div className={styles['bannerText']}>
            <p className={styles['emptyTitle']}>{t('db.board.empty.filtered.title')}</p>
            <p className={styles['emptyBody']}>{t('db.board.empty.filtered.body')}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              ctrl.setSearch('');
              ctrl.updateView({ filter: { mode: 'and', items: [] } });
            }}
          >
            {t('db.board.empty.clearFilters')}
          </Button>
        </div>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={{
          announcements: SILENT,
          screenReaderInstructions: { draggable: t('db.board.instructions') },
        }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className={styles['scroller']}>
          <SortableContext
            items={columns.map((c) => columnDndId(c.key))}
            strategy={horizontalListSortingStrategy}
          >
            <div
              role="list"
              className={styles['columns']}
              aria-label={t('db.board.label', { name: prop.name })}
            >
              {columns.map((column) => {
                const optionIndex = optionKeys().indexOf(column.key);
                return (
                  <BoardColumn
                    key={column.key}
                    column={column}
                    label={labels.get(column.key) ?? ''}
                    ids={items[column.key] ?? []}
                    rowsById={rowsById}
                    editable={column.kind === 'option'}
                    collapsed={collapsed.has(column.key)}
                    position={{ index: optionIndex, count: optionColumnCount }}
                    quickAddOpen={quickAddKey === column.key}
                    keyboardDrag={keyboardDrag}
                    activeId={drag?.kind === 'card' ? drag.activeId : null}
                    tabStopId={effectiveTabStop}
                    focusRequest={focusRequest}
                    cardProps={cardProps}
                    size={size}
                    showCover={config?.showCover === true}
                    wrap={ctrl.view.wrapCells}
                    fmt={fmt}
                    moveTargets={moveTargets}
                    actions={actions}
                    menu={menuFor(column)}
                    onQuickAddOpen={() => setQuickAddKey(column.key)}
                    onQuickAdd={(title) => addToColumn(column, title)}
                    onQuickAddClose={() => setQuickAddKey(null)}
                  />
                );
              })}
            </div>
          </SortableContext>
          {canAddColumn ? (
            <AddColumn
              onAdd={(name) => {
                const option = ctrl.addOption(name);
                if (option) announce(t('db.board.announce.columnAdded', { name: option.name }));
              }}
            />
          ) : null}
        </div>
        <DragOverlay
          dropAnimation={
            reducedMotion ? null : { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
          }
        >
          {activeRow ? (
            <div className={styles['card']} data-lifted="true" data-size={size}>
              <CardBody
                row={activeRow}
                props={cardProps}
                size={size}
                showCover={config?.showCover === true}
                wrap={ctrl.view.wrapCells}
                fmt={fmt}
              />
            </div>
          ) : activeColumn ? (
            <div className={styles['columnGhost']}>
              <span className={styles['dot']} data-tone={activeColumn.color ?? 'none'} />
              <span className={styles['columnName']} dir="auto">
                {labels.get(activeColumn.key)}
              </span>
              <span className={styles['count']}>{(items[activeColumn.key] ?? []).length}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

export default BoardView;
