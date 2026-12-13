import { FileQuestion, FilePlus2, Undo2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import { BacklinksFooter } from '@/features/editor/BacklinksFooter';
import type { EditorControl } from '@/features/editor/Editor';
import { SaveIndicator } from '@/features/editor/SaveIndicator';
import { usePageActions } from '@/features/sidebar/usePageActions';
import { Skeleton } from '@/ui/Skeleton';
import { Breadcrumb, PageHeader } from './PageHeader';
import styles from './PageView.module.css';
import { TopBar } from './TopBar';
import { Cover } from './Cover';
import { PageOptions } from './PageOptionsPanel';
import { ErrorBoundary } from '@/features/system/ErrorBoundary';
import { togglePageOption } from './pageOptions';
import { HistoryButton } from '@/features/history/HistoryButton';
import { WritingMenu } from '@/features/writing/WritingMenu';

/** The editor (TipTap + ProseMirror + lowlight) is the heaviest module: load it on demand. */
const Editor = lazy(() => import('@/features/editor/Editor'));
/** Databases are lazy too: pages without them never download the table code. */
const DatabaseView = lazy(() => import('@/features/database/DatabaseView'));
const RowSection = lazy(() => import('@/features/database/RowSection'));

function PageContent({ page, focusTitle }: { page: Page; focusTitle: boolean }) {
  const t = useT();
  const actions = usePageActions();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<EditorControl | null>(null);
  const labelId = `body-label-${page.id}`;
  const displayTitle = page.title.trim() ? page.title : t('page.untitled');
  const parentKind = useWorkspaceStore((s) =>
    page.parentId ? s.pages[page.parentId]?.kind : undefined,
  );
  const isDatabase = page.kind === 'database';
  const isRow = parentKind === 'database';

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [page.id, focusTitle]);

  return (
    <article className={styles['page']}>
      <TopBar>
        <Breadcrumb page={page} />
        <SaveIndicator />
        {isDatabase ? null : <WritingMenu />}
        <HistoryButton page={page} />
        <PageOptions page={page} />
      </TopBar>
      <Cover page={page} />
      {page.locked ? (
        <div className={styles['trashNotice']} role="status" data-print-hide>
          <span>{t('opt.lockedNotice')}</span>
          <Button size="sm" onClick={() => togglePageOption(page.id, 'locked')}>
            {t('opt.unlockNow')}
          </Button>
        </div>
      ) : null}
      {page.archivedAt !== null ? (
        <div className={styles['trashNotice']} role="status">
          <span>{t('trash.notice')}</span>
          <Button size="sm" onClick={() => actions.restore(page.id)}>
            <Undo2 size={14} aria-hidden="true" />
            {t('trash.restore')}
          </Button>
        </div>
      ) : null}
      <div
        className={styles['column']}
        data-page-column
        data-wide={isDatabase || undefined}
        data-page-width={page.fullWidth ? 'full' : undefined}
        data-small-text={page.smallText ? 'true' : undefined}
      >
        <PageHeader
          page={page}
          titleRef={titleRef}
          onTitleEnter={() => bodyRef.current?.focus('start')}
        />
        {isDatabase ? (
          <div className={styles['body']}>
            <Suspense fallback={<Skeleton height={120} />}>
              <ErrorBoundary area="database" resetKey={page.id}>
                <DatabaseView databaseId={page.id} />
              </ErrorBoundary>
            </Suspense>
          </div>
        ) : (
          <>
            {isRow ? (
              <Suspense fallback={<Skeleton height={80} />}>
                <RowSection row={page} />
              </Suspense>
            ) : null}
            <span id={labelId} className="sr-only">
              {t('ed.editor.label', { title: displayTitle })}
            </span>
            <div className={styles['body']}>
              <Suspense
                fallback={
                  <div
                    role="status"
                    aria-label={t('app.loading')}
                    className={styles['bodyLoading']}
                  >
                    <Skeleton height={16} />
                    <Skeleton height={16} width="82%" />
                    <Skeleton height={16} width="64%" />
                  </div>
                }
              >
                <Editor page={page} labelledBy={labelId} controlRef={bodyRef} />
              </Suspense>
            </div>
          </>
        )}
        <div data-print-hide>
          <BacklinksFooter pageId={page.id} />
        </div>
      </div>
    </article>
  );
}

/** `pageId` is given by the split pane; the main pane reads it from the route. */
export function PageView({ pageId }: { pageId?: string } = {}) {
  const { id: routeId } = useParams();
  const id = pageId ?? routeId;
  const location = useLocation();
  const page = useWorkspaceStore((s) => (id ? s.pages[id] : undefined));
  if (!page) return <NotFound />;
  const focusTitle = (location.state as { focusTitle?: boolean } | null)?.focusTitle === true;
  return <PageContent key={page.id} page={page} focusTitle={focusTitle} />;
}

export function NotFound() {
  const t = useT();
  const navigate = useNavigate();
  return (
    <div className={styles['page']}>
      <TopBar />
      <div className={styles['empty']}>
        <FileQuestion size={40} aria-hidden="true" className={styles['emptyIcon']} />
        <h1 className={styles['emptyTitle']}>{t('notFound.title')}</h1>
        <p className={styles['emptyBody']}>{t('notFound.body')}</p>
        <Button variant="primary" onClick={() => navigate('/')}>
          {t('common.home')}
        </Button>
      </div>
    </div>
  );
}

export function EmptyState() {
  const t = useT();
  const actions = usePageActions();
  return (
    <div className={styles['page']}>
      <TopBar />
      <div className={styles['empty']}>
        <FilePlus2 size={40} aria-hidden="true" className={styles['emptyIcon']} />
        <h1 className={styles['emptyTitle']}>{t('empty.title')}</h1>
        <p className={styles['emptyBody']}>{t('empty.body')}</p>
        <Button variant="primary" onClick={() => actions.create(null)}>
          {t('empty.create')}
        </Button>
      </div>
    </div>
  );
}

/** Opens the Welcome page once, right after the first-run seed. Otherwise shows the empty state. */
export function HomeRoute() {
  const navigate = useNavigate();
  const firstRunPageId = useWorkspaceStore((s) => s.firstRunPageId);
  useEffect(() => {
    if (firstRunPageId) {
      useWorkspaceStore.setState({ firstRunPageId: null });
      navigate(`/p/${firstRunPageId}`, { replace: true });
    }
  }, [firstRunPageId, navigate]);
  return firstRunPageId ? null : <EmptyState />;
}
