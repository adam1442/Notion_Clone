/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- rows are ARIA list items with a roving tabindex (exactly one row is in the tab order) and own the arrow/Enter/F2/Alt+arrow keys of that pattern. */
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  GripVertical,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  locate,
  placeCard,
  stepAcross,
  type BoardColumn,
  type BoardItems,
} from '@/core/database/board';
import { viewColumns } from '@/core/database/defaults';
import type { Property } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { getCellValue, isEmptyValue } from '@/core/query/values';
import { useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Button } from '@/ui/Button';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { CellDisplay } from '../CellDisplay';
import { useDbFormat, type DbFormat } from '../format';
import { columnLabel } from '../groupLabel';
import type { DatabaseController } from '../useDatabase';
import { useGroups } from '../useGroups';
import styles from './list.module.css';

export interface ListViewProps {
  ctrl: DatabaseController;
  onOpenRow: (id: ID) => void;
  /** Incremented by the toolbar's "New" button: appends an item and starts renaming it. */
  newRequest: number;
}

const SECTION_PREFIX = 'sec:';
const UNGROUPED = '';

interface RowActions {
  open: (id: ID) => void;
  setTabStop: (id: ID) => void;
  focusStep: (id: ID, step: 'up' | 'down' | 'home' | 'end') => void;
  startRename: (id: ID) => void;
  commitRename: (id: ID, title: string | null) => void;
  move: (id: ID, direction: 'up' | 'down') => void;
  moveTo: (id: ID, sectionKey: string) => void;
  duplicate: (id: ID) => void;
  remove: (id: ID) => void;
  toggle: (id: ID, propId: ID, checked: boolean) => void;
}

interface ListRowProps {
  row: Page;
  sectionKey: string;
  index: number;
  total: number;
  props: readonly Property[];
  tabStop: boolean;
  editing: boolean;
  wrap: boolean;
  fmt: DbFormat;
  canReorder: boolean;
  moveTargets: readonly { key: string; label: string }[];
  actions: RowActions;
}

function RenameField({ row, onDone }: { row: Page; onDone: (title: string | null) => void }) {
  const t = useT();
  const [value, setValue] = useState(row.title);
  const finished = useRef(false);
  const finish = (title: string | null): void => {
    if (finished.current) return;
    finished.current = true;
    onDone(title);
  };
  return (
    <input
      className={styles['rename']}
      dir="auto"
      // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to rename this item
      autoFocus
      value={value}
      aria-label={t('db.list.item.renameLabel', { title: row.title })}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(value);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
      onBlur={() => finish(value)}
    />
  );
}

const ListRow = memo(function ListRow({
  row,
  sectionKey,
  index,
  total,
  props,
  tabStop,
  editing,
  wrap,
  fmt,
  canReorder,
  moveTargets,
  actions,
}: ListRowProps) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = row.title.trim() === '' ? t('page.untitled') : row.title;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: row.id,
    data: { type: 'row', sectionKey },
    disabled: !canReorder,
    attributes: { tabIndex: -1, roleDescription: t('db.list.item.handleRole') },
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return;
    const { key } = event;
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault();
      actions.move(row.id, key === 'ArrowUp' ? 'up' : 'down');
    } else if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      event.preventDefault();
      actions.focusStep(
        row.id,
        key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : key === 'Home' ? 'home' : 'end',
      );
    } else if (key === 'Enter') {
      event.preventDefault();
      actions.open(row.id);
    } else if (key === 'F2') {
      event.preventDefault();
      actions.startRename(row.id);
    } else if (key === 'ContextMenu' || (key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      setMenuOpen(true);
    }
  };

  const shown = props.filter(
    (prop) => prop.type === 'checkbox' || !isEmptyValue(getCellValue(row, prop)),
  );

  return (
    <div
      ref={setNodeRef}
      role="listitem"
      className={styles['row']}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      tabIndex={tabStop ? 0 : -1}
      data-row-id={row.id}
      data-dragging={isDragging || undefined}
      aria-label={t('db.list.item.label', { title })}
      aria-posinset={index + 1}
      aria-setsize={total}
      onKeyDown={onKeyDown}
      onFocus={(event) => event.target === event.currentTarget && actions.setTabStop(row.id)}
      onClick={(event) => {
        if (event.currentTarget.contains(event.target as Node)) actions.open(row.id);
      }}
      onDoubleClick={(event) => {
        if (
          event.target === event.currentTarget ||
          (event.target as HTMLElement).dataset['title']
        ) {
          actions.startRename(row.id);
        }
      }}
    >
      {canReorder ? (
        <button
          {...attributes}
          {...listeners}
          ref={setActivatorNodeRef}
          type="button"
          className={styles['handle']}
          aria-label={t('db.list.item.drag', { title })}
          onClick={(event) => event.stopPropagation()}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
      ) : (
        <span className={styles['handleSpacer']} />
      )}
      <span className={styles['icon']} aria-hidden="true">
        {row.icon ? row.icon : <FileText size={15} />}
      </span>
      {editing ? (
        <RenameField row={row} onDone={(next) => actions.commitRename(row.id, next)} />
      ) : (
        <span
          className={styles['title']}
          dir="auto"
          data-title="true"
          data-wrap={wrap || undefined}
          data-empty={row.title.trim() === '' || undefined}
        >
          {title}
        </span>
      )}
      <span className={styles['props']}>
        {shown.map((prop, rank) => (
          <span key={prop.id} className={styles['prop']} data-rank={rank}>
            <span className="sr-only">{`${prop.name}, `}</span>
            <CellDisplay
              prop={prop}
              value={getCellValue(row, prop)}
              rowTitle={row.title}
              fmt={fmt}
              wrap={false}
              onToggle={(checked) => actions.toggle(row.id, prop.id, checked)}
            />
          </span>
        ))}
      </span>
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={styles['menuButton']}
            aria-label={t('db.list.item.menu', { title })}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal size={14} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item
            icon={<ExternalLink size={14} />}
            onSelect={() => actions.open(row.id)}
          >
            {t('db.list.item.open')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            icon={<Pencil size={14} />}
            onSelect={() => actions.startRename(row.id)}
          >
            {t('db.list.item.rename')}
          </DropdownMenu.Item>
          {moveTargets.length > 0 ? (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger icon={<MoveRight size={14} className="flip-rtl" />}>
                {t('db.board.card.moveTo')}
              </DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                {moveTargets.map((target) => (
                  <DropdownMenu.Item
                    key={target.key}
                    disabled={target.key === sectionKey}
                    onSelect={() => actions.moveTo(row.id, target.key)}
                  >
                    {target.label}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          ) : null}
          <DropdownMenu.Item icon={<Copy size={14} />} onSelect={() => actions.duplicate(row.id)}>
            {t('db.list.item.duplicate')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item
            tone="danger"
            icon={<Trash2 size={14} />}
            onSelect={() => actions.remove(row.id)}
          >
            {t('db.list.item.delete')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
});

function SectionBody({
  sectionKey,
  ids,
  label,
  children,
}: {
  sectionKey: string;
  ids: readonly ID[];
  label: string;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({
    id: `${SECTION_PREFIX}${sectionKey}`,
    data: { type: 'section', sectionKey },
  });
  return (
    <div
      ref={setNodeRef}
      role="list"
      aria-label={label}
      className={styles['rows']}
      data-empty={ids.length === 0 || undefined}
    >
      <SortableContext
        id={`${SECTION_PREFIX}${sectionKey}`}
        items={ids as ID[]}
        strategy={verticalListSortingStrategy}
      >
        {children}
      </SortableContext>
    </div>
  );
}

const SILENT: Announcements = {
  // The list announces moves itself (it knows group names and final positions).
  onDragStart: () => undefined,
  onDragMove: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const row = hits.find((hit) => !String(hit.id).startsWith(SECTION_PREFIX));
  if (row) return [row];
  const section = hits[0];
  return section ? [section] : closestCenter(args);
};

/**
 * Dense list: icon, title and the first N visible properties at the row end, optionally grouped
 * into collapsible sections. Rows form a roving-tabindex list (arrows, Home/End, Enter opens,
 * F2 renames). Reordering: drag the handle, or Alt+Up/Down (which also crosses group borders).
 */
export function ListView({ ctrl, onOpenRow, newRequest }: ListViewProps) {
  const t = useT();
  const fmt = useDbFormat();
  const announce = useUiStore((s) => s.announce);
  const groups = useGroups(ctrl);
  const { prop, columns, bucket, collapsed } = groups;
  const grouped = prop !== undefined;
  const rootRef = useRef<HTMLDivElement>(null);
  const titleProp = ctrl.meta.properties.find((p) => p.type === 'title');

  const sections = useMemo<
    { key: string; column: BoardColumn | null; label: string; rows: Page[] }[]
  >(
    () =>
      grouped
        ? columns.map((column) => ({
            key: column.key,
            column,
            label: columnLabel(column, bucket, t, fmt),
            rows: column.rows,
          }))
        : [{ key: UNGROUPED, column: null, label: t('db.list.label'), rows: ctrl.rows }],
    [grouped, columns, bucket, t, fmt, ctrl.rows],
  );
  const items = useMemo<BoardItems>(
    () => Object.fromEntries(sections.map((s) => [s.key, s.rows.map((r) => r.id)])),
    [sections],
  );
  const rowsById = useMemo(() => new Map(ctrl.rows.map((r) => [r.id, r])), [ctrl.rows]);
  const rowProps = useMemo<Property[]>(() => {
    const max = ctrl.view.listConfig?.maxProps ?? 3;
    return viewColumns(ctrl.meta, ctrl.view)
      .filter((p) => p.type !== 'title' && p.id !== prop?.id)
      .slice(0, max);
  }, [ctrl.meta, ctrl.view, prop?.id]);
  const moveTargets = useMemo(
    () => (grouped ? sections.map((s) => ({ key: s.key, label: s.label })) : []),
    [grouped, sections],
  );
  const canReorder = grouped || ctrl.view.sorts.length === 0;

  const [editingId, setEditingId] = useState<ID | null>(null);
  const [tabStop, setTabStop] = useState<ID | null>(null);
  const [activeId, setActiveId] = useState<ID | null>(null);
  const firstId = useMemo(
    () => sections.map((s) => s.rows[0]?.id).find((id) => id !== undefined) ?? null,
    [sections],
  );
  const effectiveTabStop = tabStop !== null && rowsById.has(tabStop) ? tabStop : firstId;

  const live = useRef({
    ctrl,
    items,
    sections,
    collapsed,
    t,
    announce,
    onOpenRow,
    titleProp,
    rowsById,
    grouped,
  });
  live.current = {
    ctrl,
    items,
    sections,
    collapsed,
    t,
    announce,
    onOpenRow,
    titleProp,
    rowsById,
    grouped,
  };
  const openKeys = (): string[] =>
    live.current.sections.filter((s) => !live.current.collapsed.has(s.key)).map((s) => s.key);
  const titleOf = (id: ID): string => {
    const title = live.current.rowsById.get(id)?.title.trim() ?? '';
    return title === '' ? live.current.t('page.untitled') : title;
  };

  const focusRow = useCallback((id: ID) => {
    setTabStop(id);
    let tries = 0;
    const tick = (): void => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
      if (el) el.focus();
      else if (tries++ < 30) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, []);

  /** Persists a row's final slot: a value change + position when grouped, a position otherwise. */
  const commit = (id: ID, next: BoardItems): void => {
    const slot = locate(next, id);
    if (!slot) return;
    const ids = next[slot.columnKey] ?? [];
    const origin = locate(items, id);
    if (origin?.columnKey === slot.columnKey && origin.index === slot.index) return;
    if (grouped) {
      const section = sections.find((s) => s.key === slot.columnKey);
      if (section?.column) ctrl.moveCard(id, section.column, ids);
    } else {
      ctrl.reorderRow(id, ids);
    }
    const sectionLabel = sections.find((s) => s.key === slot.columnKey)?.label ?? '';
    const sameGroup = origin?.columnKey === slot.columnKey;
    announce(
      ctrl.view.sorts.length > 0 && sameGroup
        ? t('db.list.announce.sorted')
        : grouped && !sameGroup
          ? t('db.list.announce.movedGroup', {
              name: titleOf(id),
              group: sectionLabel,
              position: slot.index + 1,
              total: ids.length,
            })
          : t('db.list.announce.moved', {
              name: titleOf(id),
              position: slot.index + 1,
              total: ids.length,
            }),
    );
  };

  const addItem = (section: { key: string; column: BoardColumn | null; rows: Page[] }): void => {
    const id = section.column ? ctrl.addCard(section.column, '', section.rows) : ctrl.addRow();
    if (id) {
      setEditingId(id);
      setTabStop(id);
    }
  };

  const seenRequest = useRef(newRequest);
  useEffect(() => {
    if (seenRequest.current === newRequest) return;
    seenRequest.current = newRequest;
    const first = sections.find((s) => !collapsed.has(s.key)) ?? sections[0];
    if (first) addItem(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the request counter only
  }, [newRequest]);

  const actions = useMemo<RowActions>(
    () => ({
      open: (id) => live.current.onOpenRow(id),
      setTabStop,
      focusStep: (id, step) => {
        const { items: all } = live.current;
        const at = locate(all, id);
        if (!at) return;
        let target: ID | null = null;
        if (step === 'home' || step === 'end') {
          const ids = all[at.columnKey] ?? [];
          target = (step === 'home' ? ids[0] : ids[ids.length - 1]) ?? null;
        } else {
          // Up/Down walk the whole list, crossing group borders like one continuous column.
          const flat = openKeys().flatMap((key) => all[key] ?? []);
          target = flat[flat.indexOf(id) + (step === 'up' ? -1 : 1)] ?? null;
        }
        if (target) focusRow(target);
      },
      startRename: (id) => setEditingId(id),
      commitRename: (id, title) => {
        setEditingId(null);
        const { ctrl: c, titleProp: tp, rowsById: byId } = live.current;
        const row = byId.get(id);
        if (title !== null && tp && row && title !== row.title) c.setCell(id, tp.id, title);
        focusRow(id);
      },
      move: (id, direction) => {
        const { items: all, ctrl: c, grouped: isGrouped } = live.current;
        if (c.view.sorts.length > 0 && !isGrouped) {
          live.current.announce(live.current.t('db.list.announce.sorted'));
          return;
        }
        const result = stepAcross(all, openKeys(), id, direction);
        if (!result) return;
        commitRef.current(id, result.items);
        focusRow(id);
      },
      moveTo: (id, sectionKey) => {
        const { items: all } = live.current;
        const ids = all[sectionKey] ?? [];
        commitRef.current(id, placeCard(all, id, sectionKey, ids.length));
      },
      duplicate: (id) => live.current.ctrl.duplicateRows([id]),
      remove: (id) => live.current.ctrl.deleteRows([id]),
      toggle: (id, propId, checked) => live.current.ctrl.setCell(id, propId, checked),
    }),
    [focusRow],
  );
  const commitRef = useRef(commit);
  commitRef.current = commit;

  // ---- pointer drag
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const handleDragEnd = (event: DragEndEvent): void => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    const from = locate(items, id);
    if (!from) return;
    let target: string;
    let index: number;
    if (overId.startsWith(SECTION_PREFIX)) {
      target = overId.slice(SECTION_PREFIX.length);
      index = (items[target] ?? []).filter((x) => x !== id).length;
    } else {
      const overSlot = locate(items, overId);
      if (!overSlot) return;
      target = overSlot.columnKey;
      const translated = active.rect.current.translated;
      const below =
        translated !== null &&
        translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
      index = target === from.columnKey ? overSlot.index : overSlot.index + (below ? 1 : 0);
    }
    commit(id, placeCard(items, id, target, index));
    focusRow(id);
  };

  const toggleSection = (key: string, label: string): void => {
    const next = new Set(collapsed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    ctrl.setListConfig({ collapsed: [...next] }, 'db.cmd.collapseColumn');
    announce(
      t(next.has(key) ? 'db.board.announce.collapsed' : 'db.board.announce.expanded', {
        name: label,
      }),
    );
  };

  const noRows = ctrl.liveRows.length === 0;
  const filteredOut = !noRows && ctrl.rows.length === 0;
  const activeRow = activeId ? rowsById.get(activeId) : undefined;

  const renderRows = (section: (typeof sections)[number]): ReactNode =>
    (items[section.key] ?? []).map((id, index, all) => {
      const row = rowsById.get(id);
      if (!row) return null;
      return (
        <ListRow
          key={row.id}
          row={row}
          sectionKey={section.key}
          index={index}
          total={all.length}
          props={rowProps}
          tabStop={effectiveTabStop === row.id}
          editing={editingId === row.id}
          wrap={ctrl.view.wrapCells}
          fmt={fmt}
          canReorder={canReorder}
          moveTargets={moveTargets}
          actions={actions}
        />
      );
    });

  return (
    <div ref={rootRef} className={styles['root']}>
      {noRows || filteredOut ? (
        <div className={styles['empty']}>
          <svg viewBox="0 0 96 64" width="96" height="64" aria-hidden="true">
            {[10, 26, 42].map((y) => (
              <g key={y}>
                <circle cx="16" cy={y + 4} r="3" className={styles['glyphDot']} />
                <rect
                  x="26"
                  y={y}
                  width={y === 26 ? 44 : 56}
                  height="8"
                  rx="3"
                  className={styles['glyphBar']}
                />
              </g>
            ))}
          </svg>
          <p className={styles['emptyTitle']}>
            {noRows ? t('db.list.empty.title') : t('db.list.empty.filtered.title')}
          </p>
          <p className={styles['emptyBody']}>
            {noRows ? t('db.list.empty.body') : t('db.list.empty.filtered.body')}
          </p>
          {noRows ? (
            <Button variant="primary" size="sm" onClick={() => sections[0] && addItem(sections[0])}>
              <Plus size={14} aria-hidden="true" />
              {t('db.list.add')}
            </Button>
          ) : (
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
          )}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          accessibility={{
            announcements: SILENT,
            screenReaderInstructions: { draggable: t('db.list.instructions') },
          }}
          onDragStart={(event) => setActiveId(String(event.active.id))}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          {sections.map((section) => {
            const isCollapsed = grouped && collapsed.has(section.key);
            const count = section.rows.length;
            return (
              <section
                key={section.key}
                className={styles['section']}
                aria-label={
                  grouped
                    ? t('db.list.group.label', { name: section.label, count })
                    : t('db.list.label')
                }
              >
                {grouped ? (
                  <div className={styles['sectionHeader']}>
                    <button
                      type="button"
                      className={styles['sectionToggle']}
                      aria-expanded={!isCollapsed}
                      aria-label={t('db.list.group.toggle', { name: section.label, count })}
                      onClick={() => toggleSection(section.key, section.label)}
                    >
                      <ChevronDown size={14} aria-hidden="true" className={styles['chevron']} />
                      <span
                        className={styles['dot']}
                        data-tone={section.column?.color ?? 'none'}
                        aria-hidden="true"
                      />
                      <span className={styles['sectionName']} dir="auto">
                        {section.label}
                      </span>
                      <span className={styles['sectionCount']} aria-hidden="true">
                        {count}
                      </span>
                    </button>
                    <IconButton
                      label={t('db.list.addInGroup', { group: section.label })}
                      size="sm"
                      tooltip={false}
                      onClick={() => addItem(section)}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                ) : null}
                {isCollapsed ? null : (
                  <SectionBody
                    sectionKey={section.key}
                    ids={items[section.key] ?? []}
                    label={
                      grouped
                        ? t('db.list.group.label', { name: section.label, count })
                        : t('db.list.label')
                    }
                  >
                    {renderRows(section)}
                  </SectionBody>
                )}
              </section>
            );
          })}
          {!grouped ? (
            <button
              type="button"
              className={styles['addItem']}
              onClick={() => sections[0] && addItem(sections[0])}
            >
              <Plus size={14} aria-hidden="true" />
              {t('db.list.add')}
            </button>
          ) : null}
          <DragOverlay dropAnimation={null}>
            {activeRow ? (
              <div className={styles['row']} data-lifted="true">
                <span className={styles['handleSpacer']} />
                <span className={styles['icon']} aria-hidden="true">
                  {activeRow.icon ? activeRow.icon : <FileText size={15} />}
                </span>
                <span className={styles['title']} dir="auto">
                  {activeRow.title.trim() === '' ? t('page.untitled') : activeRow.title}
                </span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

export default ListView;
