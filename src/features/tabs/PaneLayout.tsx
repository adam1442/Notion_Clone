import { ArrowUpRight, X } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import * as T from '@/core/tabs/tabs';
import { PageView } from '@/features/page/PageView';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/store/featuresStore';
import { useTabsStore } from '@/store/tabsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import styles from './tabs.module.css';
import { useTabActions } from './useTabActions';

/**
 * The tab strip pulls in dnd-kit's sortable (≈15 KB gz) for drag-reordering, so it is a lazy chunk (shared with
 * the database views, which use the same library); a same-height placeholder avoids a layout jump meanwhile.
 */
const TabBar = lazy(() => import('./TabBar').then((m) => ({ default: m.TabBar })));

/**
 * Tab strip + one or two panes. Each pane is its own scroll container (independent scroll) marked
 * `data-scroll-pane`, which is what typewriter scrolling looks for. The active pane gets a visible inset ring
 * only while split (a single pane needs no indicator). Pointer or focus inside a pane makes it the active one.
 */
export function PaneLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const tabsOn = useFeature('tabs');
  const tab = useTabsStore((s) => T.activeTab(s.state));
  const actions = useTabActions();
  const pageId = tab.split ? T.pageIdOfPath(tab.split.path) : null;
  const exists = useWorkspaceStore((s) => (pageId ? s.pages[pageId] !== undefined : false));
  if (!tabsOn) return <>{children}</>;
  const split = tab.split;
  return (
    <div className={styles['shell']}>
      <Suspense fallback={<div className={styles['bar']} aria-hidden="true" style={{ minBlockSize: 38 }} />}>
        <TabBar />
      </Suspense>
      <div className={styles['panes']}>
        <section
          className={styles['pane']}
          aria-label={split ? t('split.main') : undefined}
          data-scroll-pane
          data-split={split ? 'true' : undefined}
          data-active={split?.focus === 'primary' ? 'true' : undefined}
          onPointerDownCapture={() => split && split.focus !== 'primary' && actions.focusPane('primary')}
          onFocusCapture={() => split && split.focus !== 'primary' && actions.focusPane('primary')}
        >
          {children}
        </section>
        {split ? (
          <section
            className={styles['pane']}
            aria-label={t('split.second')}
            data-scroll-pane
            data-split="true"
            data-active={split.focus === 'secondary' ? 'true' : undefined}
            onPointerDownCapture={() => split.focus !== 'secondary' && actions.focusPane('secondary')}
            onFocusCapture={() => split.focus !== 'secondary' && actions.focusPane('secondary')}
          >
            <div className={styles['paneBar']} data-chrome data-print-hide>
              <IconButton label={t('split.openInMain')} size="sm" onClick={actions.splitToMain}>
                <ArrowUpRight size={14} aria-hidden="true" className="flip-rtl" />
              </IconButton>
              <IconButton label={t('split.close')} size="sm" onClick={actions.closeSplit}>
                <X size={14} aria-hidden="true" />
              </IconButton>
            </div>
            {pageId && exists ? <PageView pageId={pageId} /> : <p className={styles['missing']}>{t('split.missing')}</p>}
          </section>
        ) : null}
      </div>
    </div>
  );
}
