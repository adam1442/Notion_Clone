import { ExternalLink } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ID } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import { Skeleton } from '@/ui/Skeleton';
import { BulkBar } from './BulkBar';
import { RowPeek } from './RowPeek';
import { TableView } from './table/TableView';
import { Toolbar } from './toolbar/Toolbar';
import { useDatabase } from './useDatabase';
import styles from './database.module.css';

/** Board and list pull in the drag-and-drop/virtualisation code only when such a view is shown. */
const BoardView = lazy(() => import('./board/BoardView'));
const ListView = lazy(() => import('./list/ListView'));
const CalendarView = lazy(() => import('./power/CalendarView'));
const GalleryView = lazy(() => import('./power/GalleryView'));
const TimelineView = lazy(() => import('./power/TimelineView'));

export interface DatabaseViewProps {
  databaseId: ID;
  /** Inline block inside a page: adds its own title row and an "open as page" button. */
  embedded?: boolean;
}

function LoadingSkeleton() {
  const t = useT();
  return (
    <div role="status" aria-label={t('db.grid.loading')} className={styles['skeleton']}>
      <Skeleton height={28} />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} height={24} width={`${92 - i * 7}%`} />
      ))}
    </div>
  );
}

/**
 * A database as the user sees it. The same component renders the full-page database and the inline
 * block (`embedded`), so there is exactly one implementation of toolbar, table, peek and shortcuts.
 */
export function DatabaseView({ databaseId, embedded = false }: DatabaseViewProps) {
  const t = useT();
  const navigate = useNavigate();
  const panelId = useId();
  const page = useWorkspaceStore((s) => s.pages[databaseId]);
  const workspaceReady = useWorkspaceStore((s) => s.status === 'ready');
  const loaded = useDatabaseStore((s) => s.loaded);
  const rowOpen = useSettingsStore((s) => s.rowOpen);
  const ctrl = useDatabase(databaseId);
  const [selected, setSelected] = useState<ReadonlySet<ID>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [peekId, setPeekId] = useState<ID | null>(null);
  const peekOrigin = useRef<HTMLElement | null>(null);
  const [editRequest, setEditRequest] = useState<{ id: ID } | null>(null);
  /** Bumped by "New" in board/list views, which own their own composer/rename flow. */
  const [newRequest, setNewRequest] = useState(0);

  const isDatabase = page?.kind === 'database';
  useEffect(() => {
    if (loaded && workspaceReady && isDatabase && !ctrl)
      useDatabaseStore.getState().ensureMeta(databaseId);
  }, [loaded, workspaceReady, isDatabase, ctrl, databaseId]);

  if (!loaded || !workspaceReady) return <LoadingSkeleton />;
  if (!page || !isDatabase) return <p className={styles['emptyHint']}>{t('db.grid.missing')}</p>;
  if (!ctrl) return <LoadingSkeleton />;

  const openRow = (id: ID): void => {
    if (rowOpen === 'page') navigate(`/p/${id}`);
    else {
      peekOrigin.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPeekId(id);
    }
  };
  const newRow = (): void => {
    if (ctrl.view.type !== 'table') {
      setNewRequest((n) => n + 1);
      return;
    }
    const id = ctrl.addRow();
    if (id) setEditRequest({ id });
  };

  const newFromTemplate = (templateId: ID | null): void => {
    const id = ctrl.addRowFromTemplate(templateId);
    if (!id) return;
    if (ctrl.view.type === 'table') setEditRequest({ id });
    else openRow(id);
  };

  /** Ctrl/Cmd+Z / Shift+Z / Y for this database, except where a text field owns native undo. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]'))
      return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) ctrl.redo();
    else ctrl.undo();
  };

  return (
    // The wrapper only forwards keyboard events from its (focusable) descendants.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      className={styles['root']}
      data-embedded={embedded || undefined}
      aria-label={t('db.embedded.label', {
        title: page.title.trim() === '' ? t('page.untitled') : page.title,
      })}
      onKeyDown={onKeyDown}
    >
      {embedded ? (
        <div className={styles['embedHeader']} contentEditable={false}>
          <input
            className={styles['embedTitle']}
            dir="auto"
            aria-label={t('db.toolbar.title')}
            placeholder={t('page.untitled')}
            value={page.title}
            onChange={(event) =>
              useWorkspaceStore.getState().renamePage(page.id, event.target.value)
            }
          />
          <IconButton
            label={t('db.toolbar.openPage')}
            size="sm"
            onClick={() => navigate(`/p/${page.id}`)}
          >
            <ExternalLink size={15} aria-hidden="true" />
          </IconButton>
        </div>
      ) : null}
      <Toolbar
        ctrl={ctrl}
        panelId={panelId}
        filterOpen={filterOpen}
        onFilterOpenChange={setFilterOpen}
        onNewRow={newRow}
        onNewFromTemplate={newFromTemplate}
      />
      {selected.size > 0 && ctrl.view.type === 'table' ? (
        <BulkBar ctrl={ctrl} selected={selected} onClear={() => setSelected(new Set())} />
      ) : null}
      <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-tab-${ctrl.view.id}`}>
        {ctrl.view.type === 'board' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <BoardView ctrl={ctrl} onOpenRow={openRow} newRequest={newRequest} />
          </Suspense>
        ) : ctrl.view.type === 'list' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <ListView ctrl={ctrl} onOpenRow={openRow} newRequest={newRequest} />
          </Suspense>
        ) : ctrl.view.type === 'calendar' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <CalendarView ctrl={ctrl} onOpenRow={openRow} newRequest={newRequest} />
          </Suspense>
        ) : ctrl.view.type === 'gallery' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <GalleryView ctrl={ctrl} onOpenRow={openRow} newRequest={newRequest} />
          </Suspense>
        ) : ctrl.view.type === 'timeline' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <TimelineView ctrl={ctrl} onOpenRow={openRow} newRequest={newRequest} />
          </Suspense>
        ) : (
          <TableView
            ctrl={ctrl}
            selected={selected}
            onSelectedChange={setSelected}
            onOpenRow={openRow}
            onOpenFilter={() => setFilterOpen(true)}
            editRequest={editRequest}
          />
        )}
      </div>
      <RowPeek
        rowId={peekId}
        onClose={() => setPeekId(null)}
        onRestoreFocus={() => peekOrigin.current?.focus()}
      />
    </section>
  );
}

export default DatabaseView;
