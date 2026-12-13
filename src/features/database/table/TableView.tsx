/* eslint-disable jsx-a11y/interactive-supports-focus, jsx-a11y/click-events-have-key-events -- ARIA grid with roving tabindex: the cells are the focusable elements, the grid root only receives their bubbled keys (one handler), and the pointer click on the "New" cell has its Enter/Space equivalent in that handler. */
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
  type Header,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, GripVertical, Maximize2, Plus } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { clampWidth, DEFAULT_COLUMN_WIDTH, TITLE_COLUMN_WIDTH } from '@/core/database/defaults';
import { copyRect } from '@/core/database/paste';
import { parseTsv } from '@/core/database/tsv';
import { type CalcKind, type Property, type PropType } from '@/core/model/database';
import type { ID, Page, PropValue } from '@/core/model/types';
import { calcsFor, computeCalc } from '@/core/query/calc';
import { effectiveType, isReadOnlyType } from '@/core/model/database';
import { useAddableTypes } from '../power/useAddableTypes';
import { useDirection, useT } from '@/i18n/useT';
import type { MessageKey } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { Popover } from '@/ui/Popover';
import { useDbFormat, type DbFormat } from '../format';
import { PROP_ICONS } from '../propIcons';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';
import { ColumnPopover, moveColumnBy, resizeColumnBy } from './ColumnPopover';
import { TableCell, type GridApi, type MoveAfterEdit } from './TableCell';

const SELECT_W = 52;
const ADD_W = 48;
const VIRTUALIZE_AFTER = 200;

interface Pos {
  r: number;
  c: number;
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
const widthOf = (prop: Property): number =>
  prop.width ?? (prop.type === 'title' ? TITLE_COLUMN_WIDTH : DEFAULT_COLUMN_WIDTH);

const KEYS: ReadonlyArray<keyof GridApi> = [
  'focusCell',
  'pointerDown',
  'clickCell',
  'startEdit',
  'stopEdit',
  'commit',
  'setCell',
  'createOption',
  'setOptions',
  'setIncludeTime',
  'toggleRow',
  'openRow',
  'refocus',
];

/** Collision detection per drag kind: rows use the pointer, columns the nearest header centre. */
const collision: CollisionDetection = (args) => {
  const kind = args.active.data.current?.['type'] as string | undefined;
  const containers = args.droppableContainers.filter((c) => c.data.current?.['type'] === kind);
  return kind === 'row'
    ? pointerWithin({ ...args, droppableContainers: containers })
    : closestCenter({ ...args, droppableContainers: containers });
};

interface HeaderCellProps {
  ctrl: DatabaseController;
  prop: Property;
  header: Header<Page, unknown>;
  c: number;
  sticky: boolean;
  isActive: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onOpenFilter: () => void;
  onCloseFocus: () => void;
  onFocusCell: (r: number, c: number) => void;
}

function HeaderCell({
  ctrl,
  prop,
  header,
  c,
  sticky,
  isActive,
  menuOpen,
  onMenuOpenChange,
  onOpenFilter,
  onCloseFocus,
  onFocusCell,
}: HeaderCellProps) {
  const t = useT();
  const sort = ctrl.view.sorts.find((s) => s.propId === prop.id);
  const Icon = PROP_ICONS[prop.type];
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({
      id: prop.id,
      data: { type: 'column' },
      disabled: prop.type === 'title',
    });
  return (
    <div
      ref={setNodeRef}
      role="columnheader"
      aria-colindex={c + 1}
      aria-sort={sort ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      tabIndex={isActive ? 0 : -1}
      data-cell={`-1:${c}`}
      data-sticky={sticky || undefined}
      data-active={isActive || undefined}
      data-dragging={isDragging || undefined}
      className={styles['headerCell']}
      style={{
        inlineSize: header.getSize(),
        transform: CSS.Translate.toString(transform),
        transition,
        ...(sticky ? { insetInlineStart: SELECT_W } : {}),
      }}
      onFocus={() => onFocusCell(-1, c)}
    >
      <ColumnPopover
        ctrl={ctrl}
        prop={prop}
        open={menuOpen}
        onOpenChange={onMenuOpenChange}
        onOpenFilter={onOpenFilter}
        onCloseFocus={onCloseFocus}
      >
        <div className={styles['headerInner']}>
          <button
            type="button"
            ref={setActivatorNodeRef}
            className={styles['headerButton']}
            tabIndex={-1}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-label={t('db.grid.columnMenu', { name: prop.name })}
            title={prop.type === 'title' ? undefined : t('db.grid.dragColumn', { name: prop.name })}
            onClick={() => onMenuOpenChange(!menuOpen)}
            {...listeners}
          >
            <Icon size={14} aria-hidden="true" className={styles['headerIcon']} />
            <span className={styles['headerName']} dir="auto">
              {prop.name}
            </span>
            {sort ? (
              sort.dir === 'asc' ? (
                <ArrowUp size={12} aria-hidden="true" />
              ) : (
                <ArrowDown size={12} aria-hidden="true" />
              )
            ) : null}
          </button>
        </div>
      </ColumnPopover>
      <span
        className={styles['resizer']}
        data-resizing={header.column.getIsResizing() || undefined}
        aria-hidden="true"
        onMouseDown={header.getResizeHandler()}
        onTouchStart={header.getResizeHandler()}
        onDoubleClick={() => ctrl.setPropertyWidth(prop.id, widthOf({ ...prop, width: undefined }))}
      />
    </div>
  );
}

interface BodyRowProps {
  row: Page;
  r: number;
  cols: readonly Property[];
  widths: readonly number[];
  totalWidth: number;
  activeCol: number | null;
  editing: { c: number; initial?: string } | null;
  range: { c0: number; c1: number } | null;
  selected: boolean;
  canDrag: boolean;
  dropPlace: 'before' | 'after' | null;
  start: number | null;
  fmt: DbFormat;
  wrap: boolean;
  api: GridApi;
  measure: ((el: HTMLElement | null) => void) | null;
}

const BodyRow = memo(function BodyRow({
  row,
  r,
  cols,
  widths,
  totalWidth,
  activeCol,
  editing,
  range,
  selected,
  canDrag,
  dropPlace,
  start,
  fmt,
  wrap,
  api,
  measure,
}: BodyRowProps) {
  const t = useT();
  const drag = useDraggable({
    id: `row:${row.id}`,
    data: { type: 'row', rowId: row.id },
    disabled: !canDrag,
  });
  const drop = useDroppable({ id: `row:${row.id}`, data: { type: 'row', rowId: row.id } });
  const title = row.title.trim() === '' ? t('page.untitled') : row.title;
  return (
    <div
      role="row"
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
        measure?.(el);
      }}
      aria-rowindex={r + 2}
      aria-selected={selected}
      data-index={r}
      data-selected={selected || undefined}
      data-drop={dropPlace ?? undefined}
      data-virtual={start !== null || undefined}
      className={styles['row']}
      style={{
        inlineSize: totalWidth,
        ...(start !== null ? { transform: `translateY(${start}px)` } : {}),
      }}
    >
      <div
        role="gridcell"
        aria-colindex={1}
        tabIndex={activeCol === 0 ? 0 : -1}
        data-cell={`${r}:0`}
        data-active={activeCol === 0 || undefined}
        data-sticky="true"
        className={styles['selectCell']}
        style={{ inlineSize: SELECT_W }}
        onFocus={() => api.focusCell(r, 0)}
        onPointerDown={() => api.pointerDown(r, 0)}
      >
        {canDrag ? (
          <button
            type="button"
            className={styles['rowHandle']}
            ref={drag.setActivatorNodeRef}
            aria-label={t('db.grid.dragRow', { title })}
            {...drag.attributes}
            {...drag.listeners}
            tabIndex={-1}
          >
            <GripVertical size={14} aria-hidden="true" />
          </button>
        ) : null}
        <input
          type="checkbox"
          className={styles['checkbox']}
          tabIndex={-1}
          checked={selected}
          aria-label={t('db.grid.selectRow', { title })}
          onChange={() => undefined}
          onClick={(event) => {
            event.stopPropagation();
            api.toggleRow(r, event.shiftKey);
          }}
        />
        <button
          type="button"
          className={styles['openRow']}
          tabIndex={-1}
          aria-label={t('db.grid.openRow', { title })}
          onClick={() => api.openRow(row.id)}
        >
          <Maximize2 size={13} aria-hidden="true" />
        </button>
      </div>
      {cols.map((prop, i) => {
        const c = i + 1;
        return (
          <TableCell
            key={prop.id}
            row={row}
            r={r}
            c={c}
            prop={prop}
            width={widths[i] ?? DEFAULT_COLUMN_WIDTH}
            sticky={c === 1}
            isActive={activeCol === c}
            editing={editing && editing.c === c ? { initial: editing.initial } : null}
            inRange={range !== null && c >= range.c0 && c <= range.c1}
            fmt={fmt}
            wrap={wrap}
            api={api}
          />
        );
      })}
    </div>
  );
});

function FooterCell({
  ctrl,
  prop,
  width,
  c,
  r,
  isActive,
  open,
  onOpenChange,
  fmt,
  onFocusCell,
  onCloseFocus,
}: {
  ctrl: DatabaseController;
  prop: Property;
  width: number;
  c: number;
  r: number;
  isActive: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fmt: DbFormat;
  onFocusCell: (r: number, c: number) => void;
  onCloseFocus: () => void;
}) {
  const t = useT();
  const kind: CalcKind = ctrl.view.calcs?.[prop.id] ?? 'none';
  const result = useMemo(() => computeCalc(kind, ctrl.rows, prop), [kind, ctrl.rows, prop]);
  const text =
    result === null
      ? ''
      : kind === 'percentChecked'
        ? fmt.number(Math.round(result * 1000) / 10, 'percent')
        : kind.startsWith('count')
          ? fmt.number(result, 'plain')
          : fmt.number(result, prop.numberFormat);
  const choose = (next: CalcKind): void => {
    ctrl.updateView({ calcs: { ...(ctrl.view.calcs ?? {}), [prop.id]: next } });
    onOpenChange(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Anchor asChild>
        <div
          role="gridcell"
          aria-colindex={c + 1}
          tabIndex={isActive ? 0 : -1}
          data-cell={`${r}:${c}`}
          data-active={isActive || undefined}
          data-sticky={c === 1 || undefined}
          className={styles['footerCell']}
          style={{ inlineSize: width, ...(c === 1 ? { insetInlineStart: SELECT_W } : {}) }}
          onFocus={() => onFocusCell(r, c)}
        >
          <button
            type="button"
            tabIndex={-1}
            className={styles['footerButton']}
            aria-haspopup="dialog"
            aria-label={t('db.grid.calculate', { name: prop.name })}
            onClick={() => onOpenChange(!open)}
          >
            {kind === 'none' ? (
              <span className={styles['footerHint']}>{t('db.calc.none')}</span>
            ) : (
              <>
                <span className={styles['footerLabel']}>{t(`db.calc.${kind}` as MessageKey)}</span>
                <span className={styles['footerValue']}>{text}</span>
              </>
            )}
          </button>
        </div>
      </Popover.Anchor>
      <Popover.Content
        label={t('db.grid.calculate', { name: prop.name })}
        className={styles['popoverContent']}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onCloseFocus();
        }}
      >
        <div className={styles['menuList']}>
          {calcsFor(effectiveType(prop)).map((option) => (
            <button
              key={option}
              type="button"
              className={styles['menuButton']}
              aria-pressed={option === kind}
              onClick={() => choose(option)}
            >
              {t(`db.calc.${option}` as MessageKey)}
            </button>
          ))}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

export interface TableViewProps {
  ctrl: DatabaseController;
  selected: ReadonlySet<ID>;
  onSelectedChange: (next: ReadonlySet<ID>) => void;
  onOpenRow: (id: ID) => void;
  onOpenFilter: () => void;
  /** Set by the toolbar's "New" button: focus the new row's title in edit mode. */
  editRequest?: { id: ID } | null;
}

/**
 * The table view: WAI-ARIA grid (role=grid with rowgroup/row/columnheader/gridcell, virtualisation
 * aware aria-rowcount/colcount, roving tabindex), TanStack Table for column state and resizing,
 * TanStack Virtual beyond 200 rows, dnd-kit for column and row reordering.
 *
 * Navigation model: positions are (r, c). r = -1 header, 0..n-1 rows, n the "New" row, n+1 the
 * footer; c = 0 selection column, 1..m properties. Only the active cell has tabindex 0.
 */
export function TableView({
  ctrl,
  selected,
  onSelectedChange,
  onOpenRow,
  onOpenFilter,
  editRequest,
}: TableViewProps) {
  const t = useT();
  const fmt = useDbFormat();
  const rtl = useDirection() === 'rtl';
  const density = useSettingsStore((s) => s.density);
  const announce = useUiStore((s) => s.announce);
  const hintId = useId();
  const rowH = density === 'compact' ? 28 : 36;
  const { rows, columns: cols } = ctrl;
  const n = rows.length;
  const m = cols.length;
  const wrap = ctrl.view.wrapCells;

  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Pos>({ r: 0, c: 1 });
  const [anchor, setAnchor] = useState<Pos | null>(null);
  // `rowId` is set for a freshly added row whose index is not known yet: the edit target is resolved
  // by id at render time, so the editor opens in the same commit as the new row (no keystroke gap).
  const [editing, setEditing] = useState<{
    r: number;
    c: number;
    initial?: string;
    rowId?: ID;
  } | null>(null);
  const [menuFor, setMenuFor] = useState<ID | null>(null);
  const [calcFor, setCalcFor] = useState<ID | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const addableTypes = useAddableTypes();
  const [dropTarget, setDropTarget] = useState<{ id: ID; place: 'before' | 'after' } | null>(null);
  const [dragRow, setDragRow] = useState<Page | null>(null);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const focusWanted = useRef(false);
  const wasActive = useRef(false);
  const lastSelected = useRef<number | null>(null);
  const pendingEdit = useRef<ID | null>(null);
  const lastRequest = useRef<{ id: ID } | null | undefined>(null);
  if (editRequest && lastRequest.current !== editRequest) {
    lastRequest.current = editRequest;
    pendingEdit.current = editRequest.id;
    focusWanted.current = true;
    setEditing({ r: -2, c: 1, rowId: editRequest.id });
  }

  const a: Pos = { r: clamp(active.r, -1, n + 1), c: clamp(active.c, 0, m) };
  const edit = useMemo(() => {
    if (!editing) return null;
    if (editing.rowId === undefined) return editing;
    const r = rows.findIndex((row) => row.id === editing.rowId);
    return r < 0 ? null : { r, c: editing.c, initial: editing.initial };
  }, [editing, rows]);

  // ---- TanStack Table: column definitions, sizing and resize handlers
  const columnDefs = useMemo<ColumnDef<Page>[]>(
    () =>
      cols.map((prop) => ({
        id: prop.id,
        header: prop.name,
        size: widthOf(prop),
        minSize: 80,
        maxSize: 640,
        enableResizing: true,
      })),
    [cols],
  );
  const table = useReactTable({
    data: rows,
    columns: columnDefs,
    state: { columnSizing },
    onColumnSizingChange: setColumnSizing,
    columnResizeMode: 'onChange',
    columnResizeDirection: rtl ? 'rtl' : 'ltr',
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualSorting: true,
    manualFiltering: true,
  });
  const headers = table.getHeaderGroups()[0]?.headers ?? [];
  const widths = headers.map((h) => h.getSize());
  const totalWidth = SELECT_W + widths.reduce((sum, w) => sum + w, 0) + ADD_W;

  // Persist a drag-resize once, when the pointer is released (one undo entry per drag).
  const resizingId = table.getState().columnSizingInfo.isResizingColumn;
  const wasResizing = useRef<string | false>(false);
  useEffect(() => {
    const previous = wasResizing.current;
    wasResizing.current = resizingId;
    if (previous && !resizingId) {
      const width = columnSizing[previous];
      if (width !== undefined) ctrl.setPropertyWidth(previous, clampWidth(width));
      setColumnSizing({});
    }
  }, [resizingId, columnSizing, ctrl]);

  // ---- virtualisation
  const virtualize = n > VIRTUALIZE_AFTER;
  const virtualizer = useVirtualizer({
    count: n,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowH,
    overscan: 12,
    enabled: virtualize,
  });
  const items: Array<{ index: number; start: number | null }> = virtualize
    ? virtualizer.getVirtualItems().map((v) => ({ index: v.index, start: v.start }))
    : rows.map((_, index) => ({ index, start: null }));

  // ---- focus management (roving tabindex: DOM focus follows the active position)
  useLayoutEffect(() => {
    if (!focusWanted.current || edit) return;
    const root = gridRef.current;
    if (!root) return;
    const key = a.r === n ? `${n}:0` : `${a.r}:${a.c}`;
    const el = root.querySelector<HTMLElement>(`[data-cell="${key}"]`);
    if (el) {
      focusWanted.current = false;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (virtualize && a.r >= 0 && a.r < n) {
      virtualizer.scrollToIndex(a.r);
    }
  });

  const go = useCallback(
    (pos: Pos, extend = false): void => {
      focusWanted.current = true;
      setAnchor(extend && pos.r >= 0 && pos.r < n && pos.c >= 1 ? (anchor ?? a) : null);
      setActive(pos);
    },
    // `a` is derived from `active`, `n`, `m`: listing the sources keeps the callback fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anchor, active, n, m],
  );

  // New rows open straight into title editing; stale selection ids are dropped.
  useEffect(() => {
    const id = pendingEdit.current;
    if (id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) {
        pendingEdit.current = null;
        setActive({ r: index, c: 1 });
      }
    }
    if (selected.size > 0) {
      const live = new Set(rows.map((row) => row.id));
      const kept = [...selected].filter((rowId) => live.has(rowId));
      if (kept.length !== selected.size) onSelectedChange(new Set(kept));
    }
  }, [rows, selected, onSelectedChange, editRequest]);

  const rowAt = (index: number): Page | undefined => rows[index];
  const propAt = (c: number): Property | undefined => cols[c - 1];

  const addRowAfter = (index: number | null): void => {
    const after = index === null ? undefined : (rowAt(index)?.id ?? undefined);
    const id = ctrl.addRow(after);
    if (id) {
      pendingEdit.current = id;
      focusWanted.current = true;
      setEditing({ r: -2, c: 1, rowId: id });
    }
  };

  const toggleRow = (index: number, shift: boolean): void => {
    const row = rowAt(index);
    if (!row) return;
    const next = new Set(selected);
    if (shift && lastSelected.current !== null) {
      const [from, to] = [
        Math.min(lastSelected.current, index),
        Math.max(lastSelected.current, index),
      ];
      for (let i = from; i <= to; i += 1) {
        const target = rowAt(i);
        if (target) next.add(target.id);
      }
    } else if (next.has(row.id)) next.delete(row.id);
    else next.add(row.id);
    lastSelected.current = index;
    onSelectedChange(next);
    announce(t('db.announce.selected', { count: next.size }));
  };

  const range = useMemo(() => {
    if (!anchor || a.r < 0 || a.r >= n) return null;
    return {
      r0: Math.min(anchor.r, a.r),
      r1: Math.max(anchor.r, a.r),
      c0: Math.min(anchor.c, a.c),
      c1: Math.max(anchor.c, a.c),
    };
  }, [anchor, a.r, a.c, n]);

  const activeRect = (): { r0: number; r1: number; c0: number; c1: number } | null => {
    if (range) return range;
    return a.r >= 0 && a.r < n && a.c >= 1 ? { r0: a.r, r1: a.r, c0: a.c, c1: a.c } : null;
  };

  // ---- the stable callback surface handed to memoised rows
  const impl: GridApi = {
    focusCell: (r, c) => {
      if (!focusWanted.current && (active.r !== r || active.c !== c)) setActive({ r, c });
    },
    pointerDown: (r, c) => {
      wasActive.current = a.r === r && a.c === c;
    },
    clickCell: (r, c, event: ReactMouseEvent) => {
      const prop = propAt(c);
      if (event.shiftKey && a.r >= 0 && a.r < n) {
        setAnchor(anchor ?? a);
        setActive({ r, c });
        return;
      }
      setAnchor(null);
      if (
        prop &&
        wasActive.current &&
        prop.type !== 'checkbox' &&
        prop.type !== 'url' &&
        !isReadOnlyType(prop.type)
      ) {
        setEditing({ r, c });
      }
    },
    startEdit: (r, c, initial) => {
      const prop = propAt(c);
      if (
        !prop ||
        isReadOnlyType(prop.type) ||
        prop.type === 'checkbox'
      )
        return;
      setActive({ r, c });
      setEditing({ r, c, initial });
    },
    stopEdit: () => {
      setEditing(null);
      focusWanted.current = true;
    },
    commit: (r, c, rowId, propId, value, move) => {
      ctrl.setCell(rowId, propId, value);
      setEditing(null);
      focusWanted.current = true;
      const next: Record<MoveAfterEdit, Pos> = {
        down: { r: Math.min(r + 1, n - 1), c },
        right: { r, c: Math.min(c + 1, m) },
        left: { r, c: Math.max(c - 1, 1) },
        none: { r, c },
      };
      setActive(next[move]);
    },
    setCell: (rowId, propId, value) => ctrl.setCell(rowId, propId, value),
    createOption: (rowId, propId, name, multi) =>
      ctrl.createOptionAndSelect(rowId, propId, name, multi),
    setOptions: (propId, options) => ctrl.setOptions(propId, options),
    setIncludeTime: (propId, include) => ctrl.updateProperty(propId, { dateIncludeTime: include }),
    toggleRow,
    openRow: onOpenRow,
    refocus: () => {
      focusWanted.current = true;
      setActive((p) => ({ ...p }));
    },
  };
  const implRef = useRef(impl);
  implRef.current = impl;
  const api = useMemo<GridApi>(
    () =>
      Object.fromEntries(
        KEYS.map((key) => [
          key,
          (...args: unknown[]) => (implRef.current[key] as (...a: unknown[]) => unknown)(...args),
        ]),
      ) as unknown as GridApi,
    [],
  );

  // ---- keyboard
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (editing || !event.currentTarget.contains(event.target as Node)) return;
    const target = event.target as HTMLElement;
    if (!target.matches('[role="gridcell"], [role="columnheader"]')) return;
    const mod = event.ctrlKey || event.metaKey;
    const inlineEnd = rtl ? 'ArrowLeft' : 'ArrowRight';
    const inlineStart = rtl ? 'ArrowRight' : 'ArrowLeft';
    const key = event.key;
    const body = a.r >= 0 && a.r < n;
    const prop = propAt(a.c);
    const row = rowAt(a.r);
    const handled = (): void => event.preventDefault();

    if (event.altKey && !mod) {
      if (event.shiftKey && (key === inlineEnd || key === inlineStart) && prop) {
        handled();
        const delta = key === inlineEnd ? 16 : -16;
        resizeColumnBy(ctrl, prop, delta);
        announce(
          t('db.announce.columnWidth', {
            name: prop.name,
            width: clampWidth(widthOf(prop) + delta),
          }),
        );
        return;
      }
      if ((key === inlineEnd || key === inlineStart) && prop) {
        handled();
        const delta = key === inlineEnd ? 1 : -1;
        const index = moveColumnBy(ctrl, prop.id, delta);
        if (index !== null) {
          go({ r: a.r, c: a.c + delta });
          announce(t('db.announce.columnMoved', { name: prop.name, position: index + 2 }));
        }
        return;
      }
      if ((key === 'ArrowUp' || key === 'ArrowDown') && body && row) {
        handled();
        if (!ctrl.canReorderRows) return announce(t('db.announce.rowDragDisabled'));
        const delta = key === 'ArrowDown' ? 1 : -1;
        const neighbour = rowAt(a.r + delta);
        if (!neighbour) return;
        const before = delta === 1 ? (rowAt(a.r + 2)?.id ?? null) : neighbour.id;
        ctrl.moveRow(row.id, before);
        go({ r: a.r + delta, c: a.c });
        return;
      }
    }

    const move = (dr: number, dc: number): void => {
      handled();
      go(
        { r: clamp(a.r + dr, -1, n + 1), c: clamp(a.c + dc, a.r === n + 1 ? 1 : 0, m) },
        event.shiftKey,
      );
    };
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? rowH * 10) / rowH) - 2);

    switch (key) {
      case 'ArrowDown':
        return move(1, 0);
      case 'ArrowUp':
        return move(-1, 0);
      case inlineEnd:
        return move(0, 1);
      case inlineStart:
        return move(0, -1);
      case 'PageDown':
        return move(page, 0);
      case 'PageUp':
        return move(-page, 0);
      case 'Home':
        handled();
        return go(
          mod ? { r: n === 0 ? n : 0, c: 1 } : { r: a.r, c: a.r === n + 1 ? 1 : 0 },
          event.shiftKey,
        );
      case 'End':
        handled();
        return go(mod ? { r: Math.max(0, n - 1), c: m } : { r: a.r, c: m }, event.shiftKey);
      case 'Tab': {
        const forward = !event.shiftKey;
        let next: Pos = { r: a.r, c: a.c + (forward ? 1 : -1) };
        if (next.c > m) next = { r: a.r + 1, c: 0 };
        if (next.c < 0) next = { r: a.r - 1, c: m };
        if (next.r < -1 || next.r > n + 1) return; // leave the grid
        handled();
        return go({ r: next.r, c: next.r === n + 1 ? Math.max(1, next.c) : next.c });
      }
      case 'F2':
      case 'Enter': {
        if (key === 'Enter' && mod) {
          handled();
          return addRowAfter(body ? a.r : null);
        }
        handled();
        if (a.r === -1 && prop) return setMenuFor(prop.id);
        if (a.r === n) return addRowAfter(null);
        if (a.r === n + 1 && prop) return setCalcFor(prop.id);
        if (!body || !row) return;
        if (a.c === 0) return onOpenRow(row.id);
        if (!prop) return;
        if (prop.type === 'checkbox')
          return ctrl.setCell(row.id, prop.id, row.props[prop.id] !== true);
        if (prop.type === 'url' && event.shiftKey) {
          const link = target.querySelector('a');
          if (link) window.open(link.href, '_blank', 'noopener,noreferrer');
          return;
        }
        if (isReadOnlyType(prop.type)) return;
        return setEditing({ r: a.r, c: a.c });
      }
      case ' ': {
        if (!body || !row) return;
        if (a.c === 0) {
          handled();
          return toggleRow(a.r, event.shiftKey);
        }
        if (prop?.type === 'checkbox') {
          handled();
          return ctrl.setCell(row.id, prop.id, row.props[prop.id] !== true);
        }
        break;
      }
      case 'Escape':
        if (anchor) {
          handled();
          return setAnchor(null);
        }
        if (selected.size > 0) {
          handled();
          return onSelectedChange(new Set());
        }
        return;
      case 'Delete':
      case 'Backspace': {
        if (!body) return;
        handled();
        if (a.c === 0 || selected.size > 0) {
          const ids = selected.size > 0 ? [...selected] : row ? [row.id] : [];
          ctrl.deleteRows(ids);
          onSelectedChange(new Set());
          return;
        }
        const rect = activeRect();
        if (rect) {
          ctrl.paste({
            start: { row: rect.r0, col: rect.c0 - 1 },
            fillRect: { r0: rect.r0, r1: rect.r1, c0: rect.c0 - 1, c1: rect.c1 - 1 },
            grid: [['']],
          });
        }
        return;
      }
      default:
        break;
    }
    if (mod && key.toLowerCase() === 'a') {
      handled();
      onSelectedChange(new Set(rows.map((r) => r.id)));
      return;
    }
    if (key.length === 1 && !mod && !event.altKey && body && prop && a.c >= 1) {
      if (prop.type === 'checkbox' || isReadOnlyType(prop.type) || prop.type === 'relation') return;
      handled();
      if (
        prop.type === 'select' ||
        prop.type === 'multiSelect' ||
        prop.type === 'status' ||
        prop.type === 'date'
      ) {
        setEditing({ r: a.r, c: a.c });
      } else {
        setEditing({ r: a.r, c: a.c, initial: key });
      }
    }
  };

  // ---- clipboard (TSV, compatible with Excel / Sheets / Numbers)
  const onCopy = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('input, textarea')) return;
    const rect = activeRect();
    if (!rect) return;
    event.preventDefault();
    event.clipboardData.setData(
      'text/plain',
      copyRect(rows, cols, { r0: rect.r0, r1: rect.r1, c0: rect.c0 - 1, c1: rect.c1 - 1 }),
    );
    announce(t('db.announce.copied', { count: (rect.r1 - rect.r0 + 1) * (rect.c1 - rect.c0 + 1) }));
  };
  const onPaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('input, textarea') || editing) return;
    const text = event.clipboardData.getData('text/plain');
    const grid = parseTsv(text);
    const rect = activeRect();
    if (grid.length === 0 || !rect) return;
    event.preventDefault();
    const multi = rect.r1 > rect.r0 || rect.c1 > rect.c0;
    const result = ctrl.paste({
      start: { row: rect.r0, col: rect.c0 - 1 },
      fillRect: multi ? { r0: rect.r0, r1: rect.r1, c0: rect.c0 - 1, c1: rect.c1 - 1 } : undefined,
      grid,
    });
    const message = t('db.announce.pasted', {
      cells: result.cells,
      rows: result.rowsAdded,
      skipped: result.skipped,
    });
    announce(message);
    useUiStore.getState().pushToast({
      key: 'db.toast.pasted',
      params: { cells: result.cells, rows: result.rowsAdded, skipped: result.skipped },
      tone: result.skipped > 0 ? 'info' : 'success',
    });
  };

  // ---- drag & drop (rows and columns share one context; collision is chosen per drag kind)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragOver = ({ active: dragged, over }: DragOverEvent): void => {
    if (dragged.data.current?.['type'] !== 'row' || !over || over.data.current?.['type'] !== 'row')
      return setDropTarget(null);
    const rect = dragged.rect.current.translated;
    const place =
      rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2
        ? 'after'
        : 'before';
    setDropTarget({ id: String(over.data.current['rowId']), place });
  };
  const onDragEnd = ({ active: dragged, over }: DragEndEvent): void => {
    const target = dropTarget;
    setDropTarget(null);
    setDragRow(null);
    const kind = dragged.data.current?.['type'];
    if (kind === 'column' && over && dragged.id !== over.id) {
      const full = [...ctrl.view.propOrder, ...ctrl.meta.properties.map((p) => p.id)].filter(
        (id, i, all) =>
          all.indexOf(id) === i && ctrl.meta.properties.find((p) => p.id === id)?.type !== 'title',
      );
      ctrl.moveProperty(String(dragged.id), full.indexOf(String(over.id)));
    } else if (kind === 'row' && target) {
      const rowId = String(dragged.data.current?.['rowId']);
      if (rowId === target.id) return;
      const at = rows.findIndex((r) => r.id === target.id);
      const before = target.place === 'before' ? target.id : (rows[at + 1]?.id ?? null);
      if (before !== rowId) ctrl.moveRow(rowId, before);
    }
  };

  const sortableIds = cols.filter((p) => p.type !== 'title').map((p) => p.id);
  const allSelected = n > 0 && selected.size >= n;

  return (
    <div className={styles['gridWrap']}>
      <p id={hintId} className="sr-only">
        {t('db.grid.hint')}
      </p>
      <div ref={scrollRef} className={styles['scroller']} data-virtual={virtualize || undefined}>
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          onDragStart={({ active: dragged }) => {
            if (dragged.data.current?.['type'] === 'row')
              setDragRow(rows.find((r) => r.id === dragged.data.current?.['rowId']) ?? null);
          }}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            setDropTarget(null);
            setDragRow(null);
          }}
        >
          <div
            ref={gridRef}
            role="grid"
            aria-label={t('db.grid.label', { title: ctrl.meta.properties[0]?.name ?? '' })}
            aria-describedby={hintId}
            aria-rowcount={n + 3}
            aria-colcount={m + 1}
            aria-multiselectable="true"
            className={styles['grid']}
            style={{ inlineSize: totalWidth }}
            onKeyDown={onKeyDown}
            onCopy={onCopy}
            onPaste={onPaste}
          >
            <div role="rowgroup" className={styles['head']}>
              <div
                role="row"
                aria-rowindex={1}
                className={styles['headerRow']}
                style={{ inlineSize: totalWidth }}
              >
                <div
                  role="columnheader"
                  aria-colindex={1}
                  tabIndex={a.r === -1 && a.c === 0 ? 0 : -1}
                  data-cell="-1:0"
                  data-sticky="true"
                  data-active={(a.r === -1 && a.c === 0) || undefined}
                  className={styles['selectHeader']}
                  style={{ inlineSize: SELECT_W }}
                  onFocus={() => api.focusCell(-1, 0)}
                >
                  <input
                    type="checkbox"
                    className={styles['checkbox']}
                    tabIndex={-1}
                    checked={allSelected}
                    aria-label={t('db.grid.selectAll')}
                    onChange={(event) =>
                      onSelectedChange(
                        event.target.checked ? new Set(rows.map((r) => r.id)) : new Set(),
                      )
                    }
                  />
                </div>
                <SortableContext items={sortableIds} strategy={horizontalListSortingStrategy}>
                  {headers.map((header, i) => {
                    const prop = cols[i];
                    if (!prop) return null;
                    const c = i + 1;
                    return (
                      <HeaderCell
                        key={header.id}
                        ctrl={ctrl}
                        prop={prop}
                        header={header}
                        c={c}
                        sticky={c === 1}
                        isActive={a.r === -1 && a.c === c}
                        menuOpen={menuFor === prop.id}
                        onMenuOpenChange={(open) => setMenuFor(open ? prop.id : null)}
                        onOpenFilter={onOpenFilter}
                        onCloseFocus={() => {
                          focusWanted.current = true;
                          setActive({ r: -1, c });
                        }}
                        onFocusCell={api.focusCell}
                      />
                    );
                  })}
                </SortableContext>
                <div
                  role="columnheader"
                  aria-colindex={m + 2}
                  className={styles['addColumn']}
                  style={{ inlineSize: ADD_W }}
                >
                  <Popover.Root open={addOpen} onOpenChange={setAddOpen}>
                    <Popover.Trigger asChild>
                      <button
                        type="button"
                        className={styles['addColumnButton']}
                        tabIndex={-1}
                        aria-label={t('db.grid.addProperty')}
                      >
                        <Plus size={15} aria-hidden="true" />
                      </button>
                    </Popover.Trigger>
                    <Popover.Content
                      label={t('db.grid.addProperty')}
                      className={styles['popoverContent']}
                    >
                      <div className={styles['menuList']}>
                        {addableTypes.map((type: PropType) => {
                          const Icon = PROP_ICONS[type];
                          return (
                            <button
                              key={type}
                              type="button"
                              className={styles['menuButton']}
                              onClick={() => {
                                ctrl.addProperty(type);
                                setAddOpen(false);
                              }}
                            >
                              <Icon size={14} aria-hidden="true" />
                              {t(`db.type.${type}` as MessageKey)}
                            </button>
                          );
                        })}
                      </div>
                    </Popover.Content>
                  </Popover.Root>
                </div>
              </div>
            </div>

            <div
              role="rowgroup"
              className={styles['body']}
              style={
                virtualize
                  ? { blockSize: virtualizer.getTotalSize(), position: 'relative' }
                  : undefined
              }
            >
              {items.map(({ index, start }) => {
                const row = rows[index];
                if (!row) return null;
                const rowRange =
                  range && index >= range.r0 && index <= range.r1
                    ? { c0: range.c0, c1: range.c1 }
                    : null;
                return (
                  <BodyRow
                    key={row.id}
                    row={row}
                    r={index}
                    cols={cols}
                    widths={widths}
                    totalWidth={totalWidth}
                    activeCol={a.r === index ? a.c : null}
                    editing={edit && edit.r === index ? { c: edit.c, initial: edit.initial } : null}
                    range={
                      rowRange &&
                      (range && (range.r0 !== range.r1 || range.c0 !== range.c1) ? rowRange : null)
                    }
                    selected={selected.has(row.id)}
                    canDrag={ctrl.canReorderRows}
                    dropPlace={dropTarget && dropTarget.id === row.id ? dropTarget.place : null}
                    start={start}
                    fmt={fmt}
                    wrap={wrap}
                    api={api}
                    measure={virtualize ? virtualizer.measureElement : null}
                  />
                );
              })}
            </div>

            <div role="rowgroup">
              <div
                role="row"
                aria-rowindex={n + 2}
                className={styles['newRow']}
                style={{ inlineSize: totalWidth }}
              >
                <div
                  role="gridcell"
                  aria-colindex={1}
                  aria-colspan={m + 1}
                  tabIndex={a.r === n ? 0 : -1}
                  data-cell={`${n}:0`}
                  data-active={a.r === n || undefined}
                  className={styles['newCell']}
                  onFocus={() => api.focusCell(n, 0)}
                  onClick={() => addRowAfter(null)}
                >
                  <Plus size={14} aria-hidden="true" />
                  {t('db.grid.newRow')}
                </div>
              </div>
            </div>

            <div role="rowgroup" className={styles['foot']}>
              <div
                role="row"
                aria-rowindex={n + 3}
                className={styles['footerRow']}
                style={{ inlineSize: totalWidth }}
              >
                <div
                  role="gridcell"
                  aria-colindex={1}
                  className={styles['footerSelect']}
                  style={{ inlineSize: SELECT_W }}
                />
                {cols.map((prop, i) => (
                  <FooterCell
                    key={prop.id}
                    ctrl={ctrl}
                    prop={prop}
                    width={widths[i] ?? DEFAULT_COLUMN_WIDTH}
                    c={i + 1}
                    r={n + 1}
                    isActive={a.r === n + 1 && a.c === i + 1}
                    open={calcFor === prop.id}
                    onOpenChange={(open) => setCalcFor(open ? prop.id : null)}
                    fmt={fmt}
                    onFocusCell={api.focusCell}
                    onCloseFocus={() => {
                      focusWanted.current = true;
                      setActive({ r: n + 1, c: i + 1 });
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {dragRow ? (
              <div className={styles['dragGhost']}>
                {dragRow.title.trim() === '' ? t('page.untitled') : dragRow.title}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
      {n === 0 ? (
        <p className={styles['emptyHint']} role="status">
          {ctrl.liveRows.length === 0 ? t('db.grid.empty') : t('db.grid.noResults')}
        </p>
      ) : null}
    </div>
  );
}

export type { PropValue };
