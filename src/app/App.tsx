import { lazy, Suspense, useEffect } from 'react';
import { FloatingToolWindows } from '@/shell/FloatingToolWindows';
import { installHotkeys } from '@/actions/hotkeys';
import { MainToolbar } from '@/shell/MainToolbar';
import { IS_NATIVE, NativeTitleBar } from '@/shell/NativeTitleBar';
import { IslandLayout } from '@/shell/IslandLayout';
import { StatusBar } from '@/shell/StatusBar';
import { badgeFor } from '@/shell/toolbarWidgets';
import { useSettings } from '@/state/settings.store';
import { ContextMenuHost } from '@/ui/ContextMenu';
import { SpriteSheet } from '@/ui/icons/FileIcon';
import { ToastHost } from '@/ui/Toast';
import { TooltipHost } from '@/ui/Tooltip';
import { DialogHost } from '@/features/project/dialogs';
import { GitHost } from '@/features/git/GitHost';
import { SafetyHost } from '@/features/history/SafetyHost';
import { SearchHost } from '@/features/search/SearchHost';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { installAppearance } from '@/features/settings/appearance';
import { SidebarHost } from '@/shell/sidebar/SidebarHost';
import { installSidebarEffects } from '@/shell/sidebar/effects';
import { SettingsHost } from '@/features/settings/SettingsHost';
import { RestrictedBanner } from '@/features/trust/RestrictedBanner';
import { DebugHost } from '@/features/debug/DebugHost';
import { markOnce } from '@/features/resources/perf';
import { useWorkspace } from '@/state/workspace.store';
import { bootstrapAsync, bootstrapSync } from './bootstrap';
import { useBoot } from './bootState';

bootstrapSync();

const WelcomeScreen = lazy(() => import('@/features/welcome/WelcomeScreen'));

export default function App() {
  const theme = useSettings((s) => s.theme);
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const ready = useBoot((s) => s.ready);
  const noWorkspace = useWorkspace((s) => s.kind === 'none');
  const projectName = useWorkspace((s) => s.name);

  // Rider-style tint: the chrome takes the colour of the project badge.
  useEffect(() => {
    const style = document.documentElement.style;
    if (noWorkspace) style.removeProperty('--project-color');
    else style.setProperty('--project-color', badgeFor(projectName || 'KC').color);
  }, [noWorkspace, projectName]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    const off = installHotkeys();
    const offAppearance = installAppearance();
    const offSidebar = installSidebarEffects();
    markOnce('shell-mounted');
    void bootstrapAsync();
    return () => { off(); offAppearance(); offSidebar(); };
  }, []);

  return (
    <>
      <SpriteSheet />
      <div className="app">
        {ready && noWorkspace ? (
          <>
            {IS_NATIVE && <NativeTitleBar />}
            <ErrorBoundary label="Welcome screen">
              <Suspense fallback={null}><WelcomeScreen /></Suspense>
            </ErrorBoundary>
          </>
        ) : (
          <>
            <ErrorBoundary label="Main toolbar" compact><MainToolbar /></ErrorBoundary>
            <RestrictedBanner />
            {ready ? <IslandLayout /> : <div className="main-row" />}
          </>
        )}
        <StatusBar />
      </div>
      <ContextMenuHost />
      <SidebarHost />
      <TooltipHost />
      <ToastHost />
      <ErrorBoundary label="Dialogs"><DialogHost /></ErrorBoundary>
      <GitHost />
      <SafetyHost />
      <SearchHost />
      <FloatingToolWindows />
      <SettingsHost />
      <DebugHost />
    </>
  );
}
