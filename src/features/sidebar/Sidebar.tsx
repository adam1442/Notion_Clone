import { LogoMark } from '@/ui/brand/Logo';
import { glassClass } from '@/ui/glass';
import { ArrowDownUp, Inbox, PanelLeftClose, Plus, Search, Settings, SunMedium, Table2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useFeature } from '@/store/featuresStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { useMemo } from 'react';
import { useT } from '@/i18n/useT';
import { modKey } from '@/ui/platform';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Kbd } from '@/ui/Kbd';
import { Skeleton } from '@/ui/Skeleton';
import { TemplateMenu } from '@/features/templates/TemplateMenu';
import { selectTrash } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { FavoritesList } from './FavoritesList';
import { PageTree } from './PageTree';
import styles from './Sidebar.module.css';
import { SidebarResizer } from './SidebarResizer';
import { TrashSection } from './TrashSection';
import { usePageActions } from './usePageActions';

export function Sidebar() {
  const t = useT();
  const open = useUiStore((s) => s.sidebarOpen);
  const setOpen = useUiStore((s) => s.setSidebarOpen);
  const status = useWorkspaceStore((s) => s.status);
  const pages = useWorkspaceStore((s) => s.pages);
  const actions = usePageActions();
  const navigate = useNavigate();
  const agendaOn = useFeature('agenda');

  const favorites = useMemo(
    () =>
      Object.values(pages)
        .filter((p) => p.isFavorite && p.archivedAt === null)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [pages],
  );
  const trash = useMemo(() => selectTrash(pages), [pages]);
  const hasLivePages = useMemo(
    () => Object.values(pages).some((p) => p.archivedAt === null),
    [pages],
  );

  return (
    <aside
      className={`${styles['sidebar']} ${glassClass('default', 2)}`}
      data-open={open}
      aria-label={t('sidebar.label')}
      data-tour="sidebar"
      data-print-hide
      inert={!open}
    >
      <div className={styles['inner']}>
        <div className={styles['header']}>
          <span className={styles['logo']} aria-hidden="true">
            <LogoMark size={18} variant="mono" />
          </span>
          <span className={styles['workspace']}>{t('app.workspace')}</span>
          <IconButton
            label={t('sidebar.collapse')}
            shortcut={`${modKey()}\\`}
            size="sm"
            onClick={() => setOpen(false)}
          >
            <PanelLeftClose size={16} aria-hidden="true" className="flip-rtl" />
          </IconButton>
        </div>

        <div className={styles['scroll']}>
          <button
            type="button"
            className={styles['searchButton']}
            data-tour="search"
            onClick={() => useUiStore.getState().setSearchOpen(true)}
          >
            <Search size={15} aria-hidden="true" />
            <span className={styles['navLabel']}>{t('sidebar.search')}</span>
            <Kbd>{`${modKey()}K`}</Kbd>
          </button>

          {agendaOn ? (
            <>
              <button type="button" className={styles['searchButton']} onClick={() => navigate('/my-day')}>
                <SunMedium size={15} aria-hidden="true" />
                <span className={styles['navLabel']}>{t('agenda.nav')}</span>
              </button>
              <button
                type="button"
                className={styles['searchButton']}
                onClick={() => useWorkflowStore.getState().setCaptureOpen(true)}
              >
                <Inbox size={15} aria-hidden="true" />
                <span className={styles['navLabel']}>{t('capture.open')}</span>
                <Kbd>{`${modKey()}⇧N`}</Kbd>
              </button>
            </>
          ) : null}

          {favorites.length > 0 ? (
            <section aria-labelledby="sidebar-fav-title" className={styles['section']}>
              <div className={styles['sectionHeader']}>
                <h2 id="sidebar-fav-title" className={styles['sectionTitle']}>
                  {t('sidebar.favorites')}
                </h2>
              </div>
              <FavoritesList pages={favorites} actions={actions} />
            </section>
          ) : null}

          <section aria-labelledby="sidebar-pages-title" className={styles['section']}>
            <div className={styles['sectionHeader']}>
              <h2 id="sidebar-pages-title" className={styles['sectionTitle']}>
                {t('sidebar.pages')}
              </h2>
              <span className={styles['headerActions']} data-tour="new">
                <TemplateMenu />
                <IconButton
                  label={t('sidebar.newDatabase')}
                  size="sm"
                  onClick={() => actions.createDatabase(null)}
                >
                  <Table2 size={15} aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={t('sidebar.newPage')}
                  size="sm"
                  onClick={() => actions.create(null)}
                >
                  <Plus size={15} aria-hidden="true" />
                </IconButton>
              </span>
            </div>
            {status === 'ready' ? (
              hasLivePages ? (
                <PageTree />
              ) : (
                <p className={styles['emptyHint']}>{t('sidebar.emptyTree')}</p>
              )
            ) : (
              <div className={styles['skeletons']} role="status" aria-label={t('app.loading')}>
                <Skeleton height={22} />
                <Skeleton height={22} width="80%" />
                <Skeleton height={22} width="65%" />
              </div>
            )}
          </section>

          <div className={styles['section']}>
            <TrashSection items={trash} actions={actions} />
          </div>
        </div>

        <div className={styles['footer']}>
          <Button variant="ghost" size="sm" onClick={() => useUiStore.getState().setDataOpen(true)}>
            <ArrowDownUp size={15} aria-hidden="true" />
            {t('sidebar.data')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-tour="settings"
            onClick={() => useUiStore.getState().setSettingsOpen(true)}
          >
            <Settings size={15} aria-hidden="true" />
            {t('sidebar.settings')}
          </Button>
        </div>
      </div>
      <SidebarResizer />
    </aside>
  );
}
