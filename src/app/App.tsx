import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { installHotkeys } from '@/actions/hotkeys';
import { MainToolbar } from '@/shell/MainToolbar';
import { IS_NATIVE, NativeTitleBar } from '@/shell/NativeTitleBar';
import { IslandLayout } from '@/shell/IslandLayout';
import { StatusBar } from '@/shell/StatusBar';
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
const DevUi = lazy(() => import('./DevUi'));
const SemanticDev = lazy(() => import('@/features/editor/dev/SemanticDev'));
const X3Dev = lazy(() => import('@/features/xaml/x3/dev/X3Dev'));
const XamlPreviewSessionsDev = lazy(() => import('@/features/xaml/preview/dev/SessionsDev'));
const XamlDev = lazy(() => import('@/features/xaml/dev/XamlDev'));
const XamlTypingDev = lazy(() => import('@/features/xaml/dev/typing/TypingDev'));
const XamlProjectDev = lazy(() => import('@/features/xaml/project/dev/ProjectDev'));
const LspDev = lazy(() => import('@/features/lsp/dev/LspDev'));
const ProjectDev = lazy(() => import('@/features/project/dev/ProjectDev'));
const GitDev = lazy(() => import('@/features/git/dev/GitDev'));
const SearchDev = lazy(() => import('@/features/search/dev/SearchDev'));
const KeymapDev = lazy(() => import('@/features/search/dev/KeymapDev'));
const DotnetDev = lazy(() => import('@/features/dotnet/dev/DotnetDev'));
const MenusDev = lazy(() => import('@/features/dev/MenusDev'));
const UiKitDev = lazy(() => import('@/features/dev/UiKitDev'));

function subscribeHash(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export default function App() {
  const theme = useSettings((s) => s.theme);
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const ready = useBoot((s) => s.ready);
  const noWorkspace = useWorkspace((s) => s.kind === 'none');
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => '');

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
      {hash.startsWith('#/dev/search') ? (
        <Suspense fallback={null}>
          <SearchDev />
        </Suspense>
      ) : hash.startsWith('#/dev/keymap') ? (
        <Suspense fallback={null}>
          <KeymapDev />
        </Suspense>
      ) : hash.startsWith('#/dev/project') ? (
        <Suspense fallback={null}>
          <ProjectDev />
        </Suspense>
      ) : hash.startsWith('#/dev/lsp') ? (
        <Suspense fallback={null}>
          <LspDev />
        </Suspense>
      ) : hash.startsWith('#/dev/semantic') ? (
        <Suspense fallback={null}>
          <SemanticDev />
        </Suspense>
      ) : hash.startsWith('#/dev/xaml-preview') ? (
        <Suspense fallback={null}>
          <XamlPreviewSessionsDev />
        </Suspense>
      ) : hash.startsWith('#/dev/xaml-format') || hash.startsWith('#/dev/xaml-colors') ? (
        <Suspense fallback={null}>
          <X3Dev />
        </Suspense>
      ) : hash.startsWith('#/dev/xaml-project') ? (
        <Suspense fallback={null}>
          <XamlProjectDev />
        </Suspense>
      ) : hash.startsWith('#/dev/xaml-typing') ? (
        <Suspense fallback={null}>
          <XamlTypingDev />
        </Suspense>
      ) : hash.startsWith('#/dev/xaml') ? (
        <Suspense fallback={null}>
          <XamlDev />
        </Suspense>
      ) : hash.startsWith('#/dev/git') ? (
        <Suspense fallback={null}>
          <GitDev />
        </Suspense>
      ) : hash.startsWith('#/dev/dotnet') ? (
        <Suspense fallback={null}>
          <DotnetDev />
        </Suspense>
      ) : hash.startsWith('#/dev/menus') ? (
        <Suspense fallback={null}>
          <MenusDev />
        </Suspense>
      ) : hash.startsWith('#/dev/ui-kit') ? (
        <Suspense fallback={null}>
          <UiKitDev />
        </Suspense>
      ) : hash.startsWith('#/dev/ui') ? (
        <Suspense fallback={null}>
          <DevUi />
        </Suspense>
      ) : (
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
      )}
      <ContextMenuHost />
      <SidebarHost />
      <TooltipHost />
      <ToastHost />
      <ErrorBoundary label="Dialogs"><DialogHost /></ErrorBoundary>
      <GitHost />
      <SafetyHost />
      <SearchHost />
      <SettingsHost />
      <DebugHost />
    </>
  );
}
