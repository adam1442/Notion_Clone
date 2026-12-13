import { lazy, Suspense, useEffect, useRef, type CSSProperties } from 'react';
import { Outlet, useMatch } from 'react-router-dom';
import { PaneLayout } from '@/features/tabs/PaneLayout';
import { TabsController } from '@/features/tabs/TabsController';
import { ShortcutsDialog } from '@/features/editor/ShortcutsDialog';
import { PaletteHost } from '@/features/command/PaletteHost';
import { Tour, tourSeen } from '@/features/onboarding/Tour';
import { ErrorBoundary } from '@/features/system/ErrorBoundary';
import { SafeMode } from '@/features/system/SafeMode';
import { useRecentStore } from '@/store/recentStore';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { Sidebar } from '@/features/sidebar/Sidebar';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/store/featuresStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Skeleton } from '@/ui/Skeleton';
import { AmbientBackdrop } from '@/ui/ambient/AmbientBackdrop';
import { glassClass } from '@/ui/glass';
import { DesktopTitlebar } from '@/features/system/DesktopTitlebar';
import styles from './AppShell.module.css';

/** The graph (canvas, worker and list) is only fetched when the panel is first opened. */
const GraphPanel = lazy(() => import('@/features/graph/GraphPanel'));
/** Quick capture is fetched the first time it is opened. */
/** The recent-pages switcher likewise loads on first use. */
const QuickSwitcher = lazy(() =>
  import('@/features/tabs/QuickSwitcher').then((m) => ({ default: m.QuickSwitcher })),
);
const QuickCaptureDialog = lazy(() => import('@/features/capture/QuickCaptureDialog'));

/** True from the first time `value` is true onwards: lazy overlays stay mounted once fetched. */
function useEverTrue(value: boolean): boolean {
  const ever = useRef(false);
  if (value) ever.current = true;
  return ever.current;
}

/** Three regions: collapsible/resizable sidebar, main content, and (later) a right panel. */
export function AppShell() {
  const t = useT();
  const open = useUiStore((s) => s.sidebarOpen);
  const width = useUiStore((s) => s.sidebarWidth);
  const status = useWorkspaceStore((s) => s.status);
  const mainRef = useRef<HTMLElement>(null);
  const focusMode = useUiStore((s) => s.focusMode);
  const tourOpen = useUiStore((s) => s.tourOpen);
  const graphOpen = useUiStore((s) => s.graphOpen);
  const graphOn = useFeature('graph');
  const tabsOn = useFeature('tabs');
  const captureOpen = useWorkflowStore((s) => s.captureOpen);
  const captureSeen = useEverTrue(captureOpen);
  const switcherSeen = useEverTrue(useWorkflowStore((s) => s.switcherOpen));
  const openId = useMatch('/p/:id')?.params['id'];
  const pageExists = useWorkspaceStore((s) => (openId ? s.pages[openId] !== undefined : false));

  useEffect(() => {
    if (status === 'ready' && openId && pageExists) useRecentStore.getState().visit(openId);
  }, [status, openId, pageExists]);

  // First run: the tour starts once the workspace is visible (and the sidebar is on screen).
  useEffect(() => {
    if (status !== 'ready' || tourSeen()) return undefined;
    const timer = setTimeout(() => useUiStore.getState().setTourOpen(true), 900);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      // "?" (Shift+Slash on every layout, "؟" on Persian) opens the shortcuts, but never while typing.
      if (!mod && !event.altKey && event.code === 'Slash' && event.shiftKey) {
        const target = event.target;
        const typing =
          target instanceof HTMLElement &&
          (target.isContentEditable || target.matches('input, textarea, select'));
        if (!typing) {
          event.preventDefault();
          useUiStore.getState().setShortcutsOpen(true);
        }
        return;
      }
      if (!mod || event.altKey) return;
      // `code` as well as `key`: shortcuts must work on the Persian keyboard layout too.
      if (event.code === 'Slash' && !event.shiftKey) {
        event.preventDefault();
        useUiStore.getState().setShortcutsOpen(true);
      } else if ((event.key === '\\' || event.code === 'Backslash') && !event.shiftKey) {
        event.preventDefault();
        useUiStore.getState().toggleSidebar();
      } else if (event.code === 'KeyK') {
        event.preventDefault();
        const ui = useUiStore.getState();
        ui.setSearchOpen(!ui.searchOpen);
      } else if (event.code === 'KeyG' && event.shiftKey) {
        event.preventDefault();
        const ui = useUiStore.getState();
        ui.setGraphOpen(!ui.graphOpen);
      } else if (event.code === 'KeyF' && event.shiftKey) {
        event.preventDefault();
        const ui = useUiStore.getState();
        ui.setFocusMode(!ui.focusMode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={styles['window']}>
      <DesktopTitlebar />
      <div
        className={styles['shell']}
        data-app-shell
        data-focus={focusMode || undefined}
        data-sidebar={open ? 'open' : 'closed'}
        style={{ '--sidebar-w': `${width}px` } as CSSProperties}
      >
        <AmbientBackdrop />
        <button
          type="button"
          data-print-hide
          className={styles['skip']}
          onClick={() => mainRef.current?.focus()}
        >
          {t('app.skipToContent')}
        </button>
        <ErrorBoundary area="sidebar">
          <Sidebar />
        </ErrorBoundary>
        {open ? (
          <button
            type="button"
            tabIndex={-1}
            data-print-hide
            className={styles['backdrop']}
            aria-label={t('sidebar.collapse')}
            onClick={() => useUiStore.getState().setSidebarOpen(false)}
          />
        ) : null}
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className={styles['main']}
          data-scroll-pane
          style={tabsOn ? { overflowY: 'hidden' } : undefined}
        >
          {status === 'ready' ? (
            <PaneLayout>
              <ErrorBoundary area="page" resetKey={openId ?? ''}>
                <Outlet />
              </ErrorBoundary>
            </PaneLayout>
          ) : status === 'error' || status === 'safe' ? (
            <SafeMode />
          ) : (
            <div className={styles['loading']} role="status" aria-label={t('app.loading')}>
              <Skeleton height={56} width={56} />
              <Skeleton height={40} width="60%" />
              <Skeleton height={16} />
              <Skeleton height={16} width="85%" />
            </div>
          )}
        </main>
        <SettingsDialog />
        <PaletteHost />
        <ShortcutsDialog />
        <TabsController />
        {switcherSeen ? (
          <Suspense fallback={null}>
            <QuickSwitcher />
          </Suspense>
        ) : null}
        {captureSeen ? (
          <Suspense fallback={null}>
            <QuickCaptureDialog />
          </Suspense>
        ) : null}
        {tourOpen ? <Tour /> : null}
        {graphOpen && graphOn ? (
          <Suspense fallback={null}>
            <GraphPanel />
          </Suspense>
        ) : null}
        {focusMode ? (
          <button
            type="button"
            className={`${styles['exitFocus']} ${glassClass('strong', 2)}`}
            data-print-hide
            onClick={() => useUiStore.getState().setFocusMode(false)}
          >
            {t('focus.exit')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
