import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  defaultStatusOptions,
  newBoardView,
  newListView,
  newProperty,
  newTableView,
  viewColumns,
} from '@/core/database/defaults';
import {
  groupPropertyOf,
  pickGroupProperty,
  planAddCard,
  planAddOption,
  planCopyViewOrder,
  planMoveCard,
  planPruneViewOrder,
  planReorderRow,
  planReorderOptions,
  planUpdateOption,
  sortByViewOrder,
  weekStartFor,
  type BoardColumn,
} from '@/core/database/board';
import {
  planAddProperty,
  planAddRows,
  planAddView,
  planArchiveRows,
  planConvertProperty,
  planDeleteProperty,
  planDeleteView,
  planDuplicateProperty,
  planDuplicateRows,
  planDuplicateView,
  planMoveProperty,
  planMoveRow,
  planSetCells,
  planSetOptions,
  planSetVisible,
  planUpdateProperty,
  planUpdateView,
  mergeChanges,
  NO_CHANGE,
  type NewRowInit,
  type PropertyPatch,
} from '@/core/database/ops';
import { planPaste, type CellRect } from '@/core/database/paste';
import { computer, type ComputeWorld } from '@/core/computed/materialize';
import { wallClock } from '@/core/formula/dates';
import {
  initFromTemplate,
  newCalendarView,
  newGalleryView,
  newTemplate,
  newTimelineView,
  planDeleteTemplate,
  planUpsertTemplate,
  spanToValue,
  templateFromRow,
  type DaySpan,
} from '@/core/database/power';
import {
  planCleanupReferences,
  planConfigureRelation,
  planDeleteRelationMirror,
  planSetRelation,
} from '@/core/relations/plan';
import { planCoercion } from '@/core/database/coerce';
import { newId } from '@/core/model/ids';
import type {
  BoardConfig,
  CalendarConfig,
  GalleryConfig,
  RollupConfig,
  RowTemplate,
  TimelineConfig,
  DatabaseMeta,
  ListConfig,
  Property,
  PropType,
  SelectOption,
  View,
  ViewType,
} from '@/core/model/database';
import type { ID, Page, PropValue } from '@/core/model/types';
import { queryRows } from '@/core/query';
import { translate, type MessageKey, type MessageParams } from '@/i18n';
import { historyOf, useDatabaseStore } from '@/store/databaseStore';
import { selectAllIndex, selectAllRows, selectLiveRows } from '@/store/selectors';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useSyncExternalStore } from 'react';

/** Subset of core/formula EvalContext (kept structural so this file needs no extra import). */
export interface EvalContextLike {
  nowMs: number;
  locale: 'en' | 'fa' | 'jalali' | 'gregorian';
}

const NO_PAGES: Record<ID, Page> = Object.freeze({});

export interface PasteSummary {
  cells: number;
  rowsAdded: number;
  optionsCreated: number;
  skipped: number;
}

export interface DatabaseController {
  databaseId: ID;
  meta: DatabaseMeta;
  view: View;
  columns: Property[];
  /** Every property with `derivedType` resolved for formulas/rollups (display + pickers). */
  properties: Property[];
  /** Same, but `type` is replaced by the derived type: what the query engine understands. */
  queryProperties: Property[];
  /** Inputs of the computed overlay (also used by the formula editor's live preview). */
  computeWorld: ComputeWorld;
  computeCtx: EvalContextLike;
  /** Live rows in manual order (before filter/sort). */
  liveRows: readonly Page[];
  /** Rows as displayed: filtered, searched and sorted. */
  rows: Page[];
  search: string;
  setSearch: (value: string) => void;
  setActiveView: (viewId: ID) => void;
  /** Manual row reordering is only meaningful without a sort. */
  canReorderRows: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;

  setCell: (rowId: ID, propId: ID, value: PropValue) => void;
  setCells: (rowIds: readonly ID[], propId: ID, value: PropValue) => void;
  createOptionAndSelect: (rowId: ID, propId: ID, name: string, multi: boolean) => void;
  addRow: (afterId?: ID | null, init?: NewRowInit) => ID | null;
  duplicateRows: (ids: readonly ID[]) => void;
  deleteRows: (ids: readonly ID[]) => void;
  moveRow: (id: ID, beforeId: ID | null) => void;
  paste: (args: {
    start: { row: number; col: number };
    fillRect?: CellRect;
    grid: string[][];
  }) => PasteSummary;

  addProperty: (type: PropType) => ID;
  updateProperty: (propId: ID, patch: PropertyPatch) => void;
  setPropertyWidth: (propId: ID, width: number) => void;
  setOptions: (propId: ID, options: SelectOption[]) => void;
  deleteProperty: (propId: ID) => void;
  duplicateProperty: (propId: ID) => void;
  /** How many rows would lose information; null when the conversion is impossible. */
  previewConversion: (propId: ID, to: PropType) => number | null;
  convertProperty: (propId: ID, to: PropType) => void;
  moveProperty: (propId: ID, toIndex: number) => void;
  setVisible: (propId: ID, visible: boolean) => void;

  updateView: (patch: Partial<Omit<View, 'id'>>, label?: MessageKey) => void;
  /** Adds a view of `type`. A board picks the first select/status property to group by. */
  addView: (type?: ViewType) => ID;
  /** Creates a Status property and a board grouped by it in one undoable step. */
  addBoardWithStatus: () => ID;
  /** Sets the grouping property of the current view (board or list). */
  setGroupBy: (propId: ID | null) => void;
  /** Creates a Status property and groups the current view by it (one undo step). */
  createStatusAndGroup: () => void;
  setBoardConfig: (patch: Partial<BoardConfig>, label?: MessageKey) => void;
  setListConfig: (patch: Partial<ListConfig>, label?: MessageKey) => void;
  /**
   * Drops a card: sets the grouping value of its column and its position. `targetIds` are the
   * final ids of the target column including the card.
   */
  moveCard: (rowId: ID, column: BoardColumn, targetIds: readonly ID[]) => void;
  /** Reorders a row inside an ungrouped list (`ids` = final order). */
  reorderRow: (rowId: ID, ids: readonly ID[]) => void;
  /** Adds a card/item to a column; returns its id. */
  addCard: (column: BoardColumn, title: string, columnRows: readonly Page[]) => ID | null;
  addOption: (name: string) => SelectOption | null;
  updateOption: (
    optionId: ID,
    patch: Partial<Pick<SelectOption, 'name' | 'color'>>,
    label?: MessageKey,
  ) => void;
  reorderOptions: (orderedIds: readonly ID[]) => void;
  duplicateView: (viewId: ID) => ID | null;

  // ---- phase 6A
  setRelation: (rowId: ID, propId: ID, ids: readonly ID[]) => void;
  configureRelation: (propId: ID, targetDatabaseId: ID, twoWay: boolean) => void;
  setRollup: (propId: ID, rollup: RollupConfig) => void;
  setFormula: (propId: ID, expression: string) => void;
  setItemSpan: (rowId: ID, propId: ID, span: DaySpan, label: MessageKey) => void;
  setCalendarConfig: (patch: Partial<CalendarConfig>) => void;
  setGalleryConfig: (patch: Partial<GalleryConfig>) => void;
  setTimelineConfig: (patch: Partial<TimelineConfig>) => void;
  addRowFromTemplate: (templateId: ID | null, init?: NewRowInit) => ID | null;
  addTemplate: () => ID;
  updateTemplate: (template: RowTemplate) => void;
  deleteTemplate: (templateId: ID) => void;
  saveRowAsTemplate: (rowId: ID, name: string) => void;
  setDefaultTemplate: (templateId: ID | null) => void;
  deleteView: (viewId: ID) => void;
  renameView: (viewId: ID, name: string) => void;
}

function tr(key: MessageKey, params?: MessageParams): string {
  return translate(useSettingsStore.getState().language, key, params);
}

/** A fresh "Status" property with Not started / In progress / Done, named in the active language. */
function newStatusProperty(): Property {
  const status = newProperty('status', tr('db.default.status'), newId);
  status.options = defaultStatusOptions(
    {
      title: '',
      tags: '',
      date: '',
      status: '',
      view: '',
      notStarted: tr('db.default.notStarted'),
      inProgress: tr('db.default.inProgress'),
      done: tr('db.default.done'),
    },
    newId,
  );
  return status;
}

function announce(key: MessageKey, params?: MessageParams): void {
  useUiStore.getState().announce(tr(key, params));
}

const stored = (databaseId: ID): string | null => {
  try {
    return localStorage.getItem(`daftar.dbview.${databaseId}`);
  } catch {
    return null;
  }
};

/**
 * Binds one database to the stores: derives the displayed rows (filter → search → sort, memoised)
 * and exposes every mutation as an intention. Mutations read the *current* store state at call time
 * (never a captured render snapshot), plan a pure `Change`, and hand it to `databaseStore.apply`,
 * which makes it undoable. Returns null while the database's meta is not loaded.
 */
export function useDatabase(databaseId: ID): DatabaseController | null {
  const meta = useDatabaseStore((s) => s.metas[databaseId]);
  const liveRows = useWorkspaceStore(useShallow((s) => selectLiveRows(s.pages, databaseId)));
  const [activeId, setActiveId] = useState<ID | null>(() => stored(databaseId));
  const [search, setSearchState] = useState('');
  const deferredSearch = useDeferredValue(search);
  const historyVersion = useSyncExternalStore(
    (listener) => historyOf(databaseId).subscribe(listener),
    () => historyOf(databaseId).version,
  );

  const view = useMemo(
    () => meta?.views.find((v) => v.id === activeId) ?? meta?.views[0],
    [meta, activeId],
  );
  const metas = useDatabaseStore((s) => s.metas);
  const needsPages = meta?.properties.some((p) => p.type === 'relation' || p.type === 'rollup') ?? false;
  const worldPages = useWorkspaceStore((s) => (needsPages ? s.pages : NO_PAGES));
  const calendarPref = useSettingsStore((s) => s.calendar);
  const digitsPref = useSettingsStore((s) => s.digits);
  const overlay = useMemo(() => {
    const computeWorld: ComputeWorld = {
      metas,
      pages: worldPages,
      rowsOf: (id) => selectLiveRows(worldPages, id),
    };
    const computeCtx: EvalContextLike = {
      nowMs: wallClock(new Date(), true).ms,
      locale: calendarPref === 'jalali' ? (digitsPref === 'fa' ? 'fa' : 'jalali') : 'en',
    };
    const result = meta
      ? computer.materialize(databaseId, liveRows, computeWorld, computeCtx)
      : { rows: liveRows as Page[], properties: [] as Property[], plan: null };
    return { ...result, computeWorld, computeCtx };
  }, [meta, metas, worldPages, liveRows, databaseId, calendarPref, digitsPref]);
  const computedRows = overlay.rows;
  const properties = overlay.properties;
  const queryProperties = useMemo(
    () => properties.map((p) => (p.derivedType ? { ...p, type: p.derivedType } : p)),
    [properties],
  );
  const columns = useMemo(
    () => (meta && view ? viewColumns({ ...meta, properties }, view) : []),
    [meta, view, properties],
  );
  const rows = useMemo(() => {
    if (!meta || !view) return [];
    const queried = queryRows(computedRows, queryProperties, view, deferredSearch);
    // Board and list keep their own manual order (per-view keys); the table uses the database order.
    return view.type !== 'table' && view.sorts.length === 0
      ? sortByViewOrder(queried, view.id)
      : queried;
  }, [meta, view, computedRows, queryProperties, deferredSearch]);

  const setActiveView = useCallback(
    (viewId: ID) => {
      setActiveId(viewId);
      try {
        localStorage.setItem(`daftar.dbview.${databaseId}`, viewId);
      } catch {
        /* storage unavailable: the choice just isn't remembered */
      }
    },
    [databaseId],
  );

  const actions = useMemo(() => {
    const current = (): { meta: DatabaseMeta; view: View; pages: Record<ID, Page> } | null => {
      const m = useDatabaseStore.getState().metas[databaseId];
      if (!m) return null;
      const pages = useWorkspaceStore.getState().pages;
      const v = m.views.find((candidate) => candidate.id === activeId) ?? m.views[0];
      return v ? { meta: m, view: v, pages } : null;
    };
    const apply = (
      label: MessageKey,
      change: Parameters<ReturnType<typeof useDatabaseStore.getState>['apply']>[2],
      params?: MessageParams,
    ): boolean => useDatabaseStore.getState().apply(databaseId, tr(label, params), change);
    const now = (): number => Date.now();

    const setCells: DatabaseController['setCells'] = (rowIds, propId, value) => {
      const c = current();
      if (!c) return;
      if (c.meta.properties.find((p) => p.id === propId)?.type === 'relation') {
        // Relations keep both sides of a two-way link in sync, so they have their own planner.
        const metas = useDatabaseStore.getState().metas;
        const ids = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
        apply(
          'db.cmd.setRelation',
          mergeChanges(
            ...rowIds.map((rowId) => planSetRelation({ pages: c.pages, metas }, rowId, propId, ids, now())),
          ),
        );
        return;
      }
      const change = planSetCells(
        c.meta,
        (id) => c.pages[id],
        rowIds.map((rowId) => ({ rowId, propId, value })),
        now(),
      );
      apply('db.cmd.editCell', change);
    };

    const api: Omit<
      DatabaseController,
      | 'databaseId'
      | 'meta'
      | 'view'
      | 'columns'
      | 'properties'
      | 'queryProperties'
      | 'computeWorld'
      | 'computeCtx'
      | 'liveRows'
      | 'rows'
      | 'search'
      | 'setSearch'
      | 'setActiveView'
      | 'canReorderRows'
      | 'canUndo'
      | 'canRedo'
    > = {
      undo: () => {
        const label = useDatabaseStore.getState().undo(databaseId);
        if (label) announce('db.announce.undone', { action: label });
      },
      redo: () => {
        const label = useDatabaseStore.getState().redo(databaseId);
        if (label) announce('db.announce.redone', { action: label });
      },
      setCell: (rowId, propId, value) => setCells([rowId], propId, value),
      setCells,

      createOptionAndSelect: (rowId, propId, name, multi) => {
        const c = current();
        const prop = c?.meta.properties.find((p) => p.id === propId);
        const row = c?.pages[rowId];
        if (!c || !prop || !row) return;
        const existing = prop.options ?? [];
        const colors = ['gray', 'blue', 'green', 'yellow', 'red', 'purple'] as const;
        const option: SelectOption = {
          id: newId(),
          name: name.trim(),
          color: colors[existing.length % colors.length] ?? 'gray',
        };
        const withOption = planSetOptions(c.meta, [], propId, [...existing, option], now());
        const nextMeta = withOption.meta ?? c.meta;
        const old = row.props[propId];
        const value: PropValue = multi
          ? [...(Array.isArray(old) ? old : []), option.id]
          : option.id;
        const edit = planSetCells(nextMeta, (id) => c.pages[id], [{ rowId, propId, value }], now());
        apply('db.cmd.createOption', mergeChanges(withOption, edit), { name: option.name });
      },

      addRow: (afterId, init) => {
        const c = current();
        if (!c) return null;
        const live = selectLiveRows(c.pages, databaseId);
        const change = planAddRows(c.meta, live, [init ?? {}], {
          afterId,
          now: now(),
          makeId: newId,
        });
        const id = change.upsert[0]?.id ?? null;
        if (apply('db.cmd.addRow', change)) announce('db.announce.rowAdded');
        return id;
      },
      duplicateRows: (ids) => {
        const c = current();
        if (!c) return;
        const change = planDuplicateRows(selectLiveRows(c.pages, databaseId), ids, {
          now: now(),
          makeId: newId,
          suffix: tr('page.copySuffix'),
        });
        if (apply('db.cmd.duplicateRows', change, { count: ids.length })) {
          announce('db.announce.rowsDuplicated', { count: ids.length });
        }
      },
      deleteRows: (ids) => {
        const c = current();
        if (!c || ids.length === 0) return;
        const metas = useDatabaseStore.getState().metas;
        const archive = planArchiveRows(selectAllIndex(c.pages), ids, now());
        // Relations: drop references to the deleted rows everywhere and detach the rows themselves,
        // in the same change, so one undo restores the rows AND their links (see ARCHITECTURE 6A).
        const relationIds = c.meta.properties.filter((p) => p.type === 'relation').map((p) => p.id);
        const detached = archive.upsert.map((page) => {
          if (!ids.includes(page.id) || relationIds.length === 0) return page;
          const props = { ...page.props };
          for (const id of relationIds) delete props[id];
          return { ...page, props };
        });
        const cleanup = planCleanupReferences({ pages: c.pages, metas }, ids, now());
        const change = mergeChanges({ ...archive, upsert: detached }, cleanup);
        if (!apply('db.cmd.deleteRows', change, { count: ids.length })) return;
        announce('db.announce.rowsDeleted', { count: ids.length });
        useUiStore.getState().pushToast({
          key: 'db.toast.rowsDeleted',
          params: { count: ids.length },
          tone: 'info',
          action: { labelKey: 'db.undo', run: () => api.undo() },
        });
      },
      moveRow: (id, beforeId) => {
        const c = current();
        if (!c) return;
        const change = planMoveRow(selectLiveRows(c.pages, databaseId), id, beforeId, now());
        if (apply('db.cmd.moveRow', change)) announce('db.announce.rowMoved');
      },
      paste: ({ start, fillRect, grid }) => {
        const c = current();
        if (!c) return { cells: 0, rowsAdded: 0, optionsCreated: 0, skipped: 0 };
        const cols = viewColumns(c.meta, c.view);
        const liveNow = selectLiveRows(c.pages, databaseId);
        const displayed = queryRows(liveNow, c.meta.properties, c.view, '');
        const result = planPaste({
          meta: c.meta,
          columns: cols,
          rows: displayed,
          liveRows: liveNow,
          start,
          fillRect,
          grid,
          now: now(),
          makeId: newId,
        });
        apply('db.cmd.paste', result.change, { cells: result.cells });
        return {
          cells: result.cells,
          rowsAdded: result.rowsAdded,
          optionsCreated: result.optionsCreated,
          skipped: result.skipped,
        };
      },

      addProperty: (type) => {
        const c = current();
        if (!c) return '';
        const prop = newProperty(type, tr(`db.type.${type}` as MessageKey), newId);
        apply('db.cmd.addProperty', planAddProperty(c.meta, prop));
        return prop.id;
      },
      updateProperty: (propId, patch) => {
        const c = current();
        if (c) apply('db.cmd.editProperty', planUpdateProperty(c.meta, propId, patch));
      },
      setPropertyWidth: (propId, width) => {
        const c = current();
        const prop = c?.meta.properties.find((p) => p.id === propId);
        if (c && prop && prop.width !== width) {
          apply('db.cmd.resizeColumn', planUpdateProperty(c.meta, propId, { width }));
        }
      },
      setOptions: (propId, options) => {
        const c = current();
        if (!c) return;
        const all = selectAllRows(c.pages, databaseId);
        apply('db.cmd.editOptions', planSetOptions(c.meta, all, propId, options, now()));
      },
      deleteProperty: (propId) => {
        const c = current();
        if (!c) return;
        const all = selectAllRows(c.pages, databaseId);
        const doomed = c.meta.properties.find((p) => p.id === propId);
        const metas = useDatabaseStore.getState().metas;
        const mirror =
          doomed?.type === 'relation'
            ? planDeleteRelationMirror({ pages: c.pages, metas }, doomed, now())
            : NO_CHANGE;
        const base = planDeleteProperty(c.meta, all, propId, now());
        if (apply('db.cmd.deleteProperty', mergeChanges(base, mirror))) {
          announce('db.announce.propertyDeleted');
        }
      },
      duplicateProperty: (propId) => {
        const c = current();
        const source = c?.meta.properties.find((p) => p.id === propId);
        if (!c || !source) return;
        const all = selectAllRows(c.pages, databaseId);
        apply(
          'db.cmd.duplicateProperty',
          planDuplicateProperty(
            c.meta,
            all,
            propId,
            { id: newId(), name: `${source.name} ${tr('page.copySuffix')}` },
            now(),
          ),
        );
      },
      previewConversion: (propId, to) => {
        const c = current();
        const prop = c?.meta.properties.find((p) => p.id === propId);
        if (!c || !prop) return null;
        try {
          return planCoercion(prop, to, selectAllRows(c.pages, databaseId), newId).lossyCount;
        } catch {
          return null;
        }
      },
      convertProperty: (propId, to) => {
        const c = current();
        if (!c) return;
        const all = selectAllRows(c.pages, databaseId);
        const result = planConvertProperty(c.meta, all, propId, to, now(), newId);
        if (result) apply('db.cmd.convertProperty', result.change);
      },
      moveProperty: (propId, toIndex) => {
        const c = current();
        if (c) apply('db.cmd.moveColumn', planMoveProperty(c.meta, c.view.id, propId, toIndex));
      },
      setVisible: (propId, visible) => {
        const c = current();
        if (c) apply('db.cmd.toggleColumn', planSetVisible(c.meta, c.view.id, propId, visible));
      },

      updateView: (patch, label = 'db.cmd.editView') => {
        const c = current();
        if (c) apply(label, planUpdateView(c.meta, c.view.id, patch));
      },
      addView: (type = 'table') => {
        const c = current();
        if (!c) return '';
        const id = newId();
        const names: Record<ViewType, string> = {
          table: tr('db.default.view'),
          board: tr('db.default.board'),
          list: tr('db.default.list'),
          calendar: tr('db.default.calendar'),
          gallery: tr('db.default.gallery'),
          timeline: tr('db.default.timeline'),
        };
        const view =
          type === 'board'
            ? newBoardView(
                id,
                names.board,
                c.meta.properties,
                pickGroupProperty(c.meta)?.id ?? null,
              )
            : type === 'list'
              ? newListView(id, names.list, c.meta.properties)
              : type === 'calendar'
                ? newCalendarView(id, names.calendar, c.meta.properties)
                : type === 'gallery'
                  ? newGalleryView(id, names.gallery, c.meta.properties)
                  : type === 'timeline'
                    ? newTimelineView(id, names.timeline, c.meta.properties)
                    : newTableView(id, names.table, c.meta.properties);
        apply('db.cmd.addView', planAddView(c.meta, view));
        return id;
      },
      addBoardWithStatus: () => {
        const c = current();
        if (!c) return '';
        const status = newStatusProperty();
        const withProp = planAddProperty(c.meta, status);
        const nextMeta = withProp.meta ?? c.meta;
        const id = newId();
        const view = newBoardView(id, tr('db.default.board'), nextMeta.properties, status.id);
        apply('db.cmd.addView', mergeChanges(withProp, planAddView(withProp.meta ?? c.meta, view)));
        return id;
      },
      setGroupBy: (propId) => {
        const c = current();
        if (c) apply('db.cmd.editView', planUpdateView(c.meta, c.view.id, { groupBy: propId }));
      },
      createStatusAndGroup: () => {
        const c = current();
        if (!c) return;
        const status = newStatusProperty();
        const withProp = planAddProperty(c.meta, status);
        const group = planUpdateView(withProp.meta ?? c.meta, c.view.id, { groupBy: status.id });
        apply('db.cmd.createStatus', mergeChanges(withProp, group));
      },
      setBoardConfig: (patch, label = 'db.cmd.editView') => {
        const c = current();
        if (!c) return;
        const base: BoardConfig = c.view.boardConfig ?? { cardProps: [], hideEmptyGroups: false };
        apply(label, planUpdateView(c.meta, c.view.id, { boardConfig: { ...base, ...patch } }));
      },
      setListConfig: (patch, label = 'db.cmd.editView') => {
        const c = current();
        if (!c) return;
        const base: ListConfig = c.view.listConfig ?? { maxProps: 3 };
        apply(label, planUpdateView(c.meta, c.view.id, { listConfig: { ...base, ...patch } }));
      },
      moveCard: (rowId, column, targetIds) => {
        const c = current();
        const prop = c ? groupPropertyOf(c.meta, c.view) : undefined;
        if (!c || !prop) return;
        const calendar = useSettingsStore.getState().calendar;
        const config = c.view.type === 'list' ? c.view.listConfig : c.view.boardConfig;
        const change = planMoveCard({
          meta: c.meta,
          view: c.view,
          prop,
          group: {
            calendar,
            weekStart: weekStartFor(calendar),
            ...(config?.dateBucket ? { dateBucket: config.dateBucket } : {}),
          },
          getRow: (id) => c.pages[id],
          rowId,
          target: column,
          targetIds,
          now: now(),
        });
        apply('db.cmd.moveCard', change);
      },
      reorderRow: (rowId, ids) => {
        const c = current();
        if (!c) return;
        apply(
          'db.cmd.moveCard',
          planReorderRow({ view: c.view, getRow: (id) => c.pages[id], rowId, ids, now: now() }),
        );
      },
      addCard: (column, title, columnRows) => {
        const c = current();
        const prop = c ? groupPropertyOf(c.meta, c.view) : undefined;
        if (!c || !prop) return null;
        const change = planAddCard(
          c.meta,
          c.view,
          prop,
          column,
          selectLiveRows(c.pages, databaseId),
          { title, columnRows, now: now(), makeId: newId },
        );
        const id = change.upsert[0]?.id ?? null;
        apply('db.cmd.addCard', change);
        return id;
      },
      addOption: (name) => {
        const c = current();
        const prop = c ? groupPropertyOf(c.meta, c.view) : undefined;
        if (!c || !prop) return null;
        const { change, option } = planAddOption(c.meta, prop.id, name, newId, now());
        if (option) apply('db.cmd.addColumn', change);
        return option;
      },
      updateOption: (optionId, patch, label = 'db.cmd.editColumn') => {
        const c = current();
        const prop = c ? groupPropertyOf(c.meta, c.view) : undefined;
        if (c && prop) apply(label, planUpdateOption(c.meta, prop.id, optionId, patch, now()));
      },
      reorderOptions: (orderedIds) => {
        const c = current();
        const prop = c ? groupPropertyOf(c.meta, c.view) : undefined;
        if (c && prop) {
          apply('db.cmd.moveBoardColumn', planReorderOptions(c.meta, prop.id, orderedIds, now()));
        }
      },
      duplicateView: (viewId) => {
        const c = current();
        const source = c?.meta.views.find((v) => v.id === viewId);
        if (!c || !source) return null;
        const id = newId();
        const copy = planDuplicateView(c.meta, viewId, {
          id,
          name: `${source.name} ${tr('page.copySuffix')}`,
        });
        const order = planCopyViewOrder(selectLiveRows(c.pages, databaseId), viewId, id, now());
        apply('db.cmd.addView', mergeChanges(copy, order));
        return id;
      },
      deleteView: (viewId) => {
        const c = current();
        if (!c) return;
        const removal = planDeleteView(c.meta, viewId);
        const prune = planPruneViewOrder(selectAllRows(c.pages, databaseId), viewId, now());
        apply('db.cmd.deleteView', mergeChanges(removal, removal.meta ? prune : NO_CHANGE));
      },
      setRelation: (rowId, propId, ids) => {
        const c = current();
        if (!c) return;
        const metas = useDatabaseStore.getState().metas;
        apply('db.cmd.setRelation', planSetRelation({ pages: c.pages, metas }, rowId, propId, ids, now()));
      },
      configureRelation: (propId, targetDatabaseId, twoWay) => {
        const c = current();
        if (!c) return;
        const metas = useDatabaseStore.getState().metas;
        const source = c.pages[databaseId];
        const mirror = twoWay
          ? {
              id: newId(),
              name: tr('rel.reverseDefault', { database: source?.title || tr('rel.untitled') }),
            }
          : null;
        apply(
          'db.cmd.configureRelation',
          planConfigureRelation({ pages: c.pages, metas }, c.meta, propId, targetDatabaseId, mirror),
        );
      },
      setRollup: (propId, rollup) => {
        const c = current();
        if (c) apply('db.cmd.editRollup', planUpdateProperty(c.meta, propId, { rollup }));
      },
      setFormula: (propId, expression) => {
        const c = current();
        if (c) apply('db.cmd.editFormula', planUpdateProperty(c.meta, propId, { formula: { expression } }));
      },
      setItemSpan: (rowId, propId, span, label) => {
        const c = current();
        const row = c?.pages[rowId];
        if (!c || !row) return;
        const change = planSetCells(
          c.meta,
          (id) => c.pages[id],
          [{ rowId, propId, value: spanToValue(row.props[propId] ?? null, span) }],
          now(),
        );
        apply(label, change);
      },
      setCalendarConfig: (patch) => {
        const c = current();
        if (c) {
          apply('db.cmd.editView', planUpdateView(c.meta, c.view.id, {
            calendarConfig: { dateProp: null, mode: 'month', ...c.view.calendarConfig, ...patch },
          }));
        }
      },
      setGalleryConfig: (patch) => {
        const c = current();
        if (c) {
          apply('db.cmd.editView', planUpdateView(c.meta, c.view.id, {
            galleryConfig: { cardSize: 'M', cardProps: [], showCover: true, ...c.view.galleryConfig, ...patch },
          }));
        }
      },
      setTimelineConfig: (patch) => {
        const c = current();
        if (c) {
          apply('db.cmd.editView', planUpdateView(c.meta, c.view.id, {
            timelineConfig: { dateProp: null, zoom: 'week', ...c.view.timelineConfig, ...patch },
          }));
        }
      },
      addRowFromTemplate: (templateId, init) => {
        const c = current();
        if (!c) return null;
        const template = templateId ? c.meta.templates?.find((t) => t.id === templateId) : undefined;
        const live = selectLiveRows(c.pages, databaseId);
        const base = template ? initFromTemplate(c.meta, template) : {};
        const change = planAddRows(
          c.meta,
          live,
          [{ ...base, ...init, props: { ...(base.props ?? {}), ...(init?.props ?? {}) } }],
          { now: now(), makeId: newId },
        );
        const created = change.upsert[0];
        if (!created) return null;
        if (template?.content) created.content = structuredClone(template.content);
        if (apply('db.cmd.newFromTemplate', change)) announce('db.announce.rowAdded');
        return created.id;
      },
      addTemplate: () => {
        const c = current();
        const id = newId();
        if (c) {
          const n = (c.meta.templates?.length ?? 0) + 1;
          apply('db.cmd.editTemplates', planUpsertTemplate(c.meta, newTemplate(id, tr('tpl.defaultName', { n }))));
        }
        return id;
      },
      updateTemplate: (template) => {
        const c = current();
        if (c) apply('db.cmd.editTemplates', planUpsertTemplate(c.meta, template));
      },
      deleteTemplate: (templateId) => {
        const c = current();
        if (c) apply('db.cmd.editTemplates', planDeleteTemplate(c.meta, templateId));
      },
      saveRowAsTemplate: (rowId, name) => {
        const c = current();
        const row = c?.pages[rowId];
        if (!c || !row) return;
        apply('db.cmd.editTemplates', planUpsertTemplate(c.meta, templateFromRow(c.meta, row, newId(), name)));
        useUiStore.getState().pushToast({ key: 'tpl.saved', params: { name }, tone: 'info' });
      },
      setDefaultTemplate: (templateId) => {
        const c = current();
        if (c) apply('db.cmd.editView', planUpdateView(c.meta, c.view.id, { defaultTemplateId: templateId }));
      },
      renameView: (viewId, name) => {
        const c = current();
        if (c && name.trim() !== '')
          apply('db.cmd.renameView', planUpdateView(c.meta, viewId, { name: name.trim() }));
      },
    };
    return api;
  }, [databaseId, activeId]);

  const history = historyOf(databaseId);
  void historyVersion; // subscribed above: re-render when undo/redo availability changes
  if (!meta || !view) return null;
  return {
    databaseId,
    meta,
    view,
    columns,
    properties,
    queryProperties,
    computeWorld: overlay.computeWorld,
    computeCtx: overlay.computeCtx,
    liveRows: computedRows,
    rows,
    search,
    setSearch: setSearchState,
    setActiveView,
    canReorderRows: view.sorts.length === 0,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    ...actions,
  };
}
