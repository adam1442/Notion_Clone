// Feature registration: each future agent adds exactly one import line here.
import '@/features/trust/register';
import '@/features/updates/register';
import '@/features/spell/register';
import '@/features/explorer/register';
import '@/features/git/register';
import '@/features/terminal/register';
import '@/features/run/register';
import '@/features/debug/register';
import '@/features/problems/register';
import '@/features/nuget/register';
import '@/features/search/register';
import '@/shell/sidebar/register';
import '@/features/bookmarks/register'; // after search: adds a Search Everywhere provider
import '@/features/postfix/register';
import '@/features/mvvm/register';
import '@/features/bindingErrors/register';
import '@/features/hotreload/register';
import '@/features/notifications/register';
import '@/features/statusbar/register';
import '@/features/editor/register';
import '@/features/lsp/register';
import '@/features/inlay/register';
import '@/features/codelens/register';
import '@/features/xaml/register';
import '@/features/history/register';
import '@/features/recovery/register';
import '@/features/cleanup/register';
import '@/features/tests/register';
import '@/features/services/register'; // after lsp: overrides lsp.showLog with the Output viewer
import '@/features/settings/register';
import '@/features/diagnostics/register';
import '@/features/resources/register';
import '@/features/about/register';
import '@/features/welcome/register';
import '@/features/project/properties/register';
import '@/features/resx/register';
import '@/features/publish/register';
import '@/features/editorconfig/register';
import '@/features/assets/register';
import '@/features/dependencies/register';
import '@/features/decompile/register';
import '@/features/generated/register';
import '@/features/ef/register';
import '@/features/performance/register';
import '@/features/externalTools/register';
import '@/features/scratch/register';
import '@/features/plugins/register';
import { startPluginHost } from '@/plugins/register';

import { hydrateLayout } from '@/state/layout.store';
import { hydrateSettings } from '@/state/settings.store';
import { registerCoreActions } from './coreActions';
import { registerSearchFeature, startSearchFeature } from '@/features/search/boot';
import { startServices } from './services';
import { useBoot } from './bootState';
import { startPolish, startResources } from './startup';
import { mark } from '@/features/resources/perf';
import { getSetting } from '@/features/settings/api';
import { startThemes } from '@/features/themes/manager';

let actionsRegistered = false;
let started: Promise<void> | null = null;

/** Synchronous part: registrations only. Safe to call during module init / first render. */
export function bootstrapSync(): void {
  if (actionsRegistered) return;
  actionsRegistered = true;
  registerCoreActions();
  registerSearchFeature();
}

/** Async part: platform, demo data, persisted state. Never awaited by the first paint. */
export function bootstrapAsync(): Promise<void> {
  started ??= (async () => {
    await startServices();
    mark('platform-ready');
    await Promise.all([hydrateSettings(), hydrateLayout()]);
    await startThemes();
    mark('state-hydrated');
    startPolish();
    startPluginHost();
    void startSearchFeature();
    mark('shell-interactive');
    if (getSetting<string>('startup.behavior') !== 'welcome') {
      const { restoreLastWorkspace } = await import('@/features/project/workspaceOpen');
      await restoreLastWorkspace();
    }
    useBoot.setState({ ready: true });
    mark('bootstrap-done');
    // Desktop only (dynamic import: never evaluated in the browser preview). Registers native listeners and
    // finally tells Rust the first meaningful paint happened, which shows the hidden window.
    if (window.__TAURI_INTERNALS__) {
      void import('@/platform/tauri/shell').then((m) => m.installNativeShell()).catch((e) => console.error('[native-shell]', e));
    }
    void startResources();
  })();
  return started;
}
