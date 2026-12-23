import { registerAction } from '@/actions/registry';
import { scheduleIdle } from '@/core/async';
import { getSetting } from '@/features/settings/api';
import { registerSettings } from '@/features/settings/registry';
import { AUTO_CHECK_BOOT_DELAY_MS } from '@/plugins/install/updates';
import { registerCatalogSource } from '../catalog';

/**
 * Startup footprint of the marketplace: settings, action descriptors, a lazy catalog proxy and two one-shot hooks
 * (deferred update check, recommendations). The client, search, pipeline and dialogs sit behind dynamic imports.
 */
const CATEGORY = ['Tools', 'Plugins'];
const load = (): Promise<typeof import('./binding')> => import('./binding');
const developerMode = (): boolean => getSetting<boolean>('plugins.developerMode') === true;

registerSettings([
  {
    key: 'plugins.extraRegistries',
    type: 'string[]',
    default: [],
    title: 'Additional plugin registries (one per line)',
    description: 'https URLs of a registry index.json, or a local folder that contains an index.json (company / offline use). Packages from additional registries are never labelled “verified”.',
    category: CATEGORY,
    scope: 'app',
    group: 'Marketplace',
  },
  {
    key: 'plugins.registries',
    type: 'custom',
    default: [],
    title: 'Plugin registries',
    description: 'Advanced: [{ "id", "name", "url", "enabled" }]. Use id "official" to repoint or disable the built-in registry.',
    category: CATEGORY,
    scope: 'app',
    visibleWhen: () => false,
  },
  {
    key: 'plugins.autoCheckUpdates',
    type: 'boolean',
    default: true,
    title: 'Check for plugin updates automatically',
    description: 'At most once every 24 hours, shortly after start when the app is idle. Only checks — nothing is installed unless “Update plugins automatically” is on.',
    category: CATEGORY,
    scope: 'app',
    group: 'Marketplace',
  },
  {
    key: 'plugins.autoUpdate',
    type: 'boolean',
    default: false,
    title: 'Update plugins automatically',
    description: 'Installs updates found by the automatic check, but only when they request no permission you have not already granted.',
    category: CATEGORY,
    scope: 'app',
    group: 'Marketplace',
  },
  {
    key: 'plugins.suggestPlugins',
    type: 'boolean',
    default: true,
    title: 'Suggest plugins for unknown file types',
    description: 'Shows a dismissible notification when you open a file that an available (or installed but disabled) plugin supports. Uses the downloaded or bundled list only — no network request.',
    category: CATEGORY,
    scope: 'app',
    group: 'Marketplace',
  },
  {
    key: 'plugins.developerMode',
    type: 'boolean',
    default: false,
    title: 'Plugin developer mode',
    description: 'Shows the “Developer: …” commands (load a plugin from a folder with hot reload, reload a plugin, open its log).',
    category: CATEGORY,
    scope: 'app',
    group: 'Development',
  },
]);

registerCatalogSource({
  id: 'registry',
  title: 'Marketplace',
  search: async (q, signal) => (await (await load()).getMarketplace()).search(q, signal),
  details: async (id) => (await (await load()).getMarketplace()).details(id),
  installedUpdates: async () => (await (await load()).getMarketplace()).installedUpdates(),
  install: async (id, version, progress, signal) => (await (await load()).getMarketplace()).install(id, version, progress, signal),
});

registerAction({
  id: 'plugins.checkForUpdates',
  title: 'Check for Plugin Updates',
  category: 'Plugins',
  aliases: ['plugin updates', 'update plugins'],
  menu: { path: ['Tools'], order: 92, group: 'plugins' },
  run: async () => (await import('./commands')).checkUpdatesCommand(),
});
registerAction({
  id: 'plugins.updateAll',
  title: 'Update All Plugins',
  category: 'Plugins',
  run: async () => (await import('./commands')).updateAllCommand(),
});
registerAction({
  id: 'plugins.rollback',
  title: 'Roll Back a Plugin to its Previous Version…',
  category: 'Plugins',
  run: async () => (await import('./commands')).rollbackCommand(),
});
registerAction({
  id: 'plugins.dev.loadFolder',
  title: 'Developer: Load Plugin from Folder…',
  category: 'Plugins',
  aliases: ['dev plugin', 'load unpacked plugin'],
  enabled: developerMode,
  run: async () => (await import('./commands')).loadFolderCommand(),
});
registerAction({
  id: 'plugins.dev.reload',
  title: 'Developer: Reload Plugin',
  category: 'Plugins',
  enabled: developerMode,
  run: async () => (await import('./commands')).reloadPluginCommand(),
});
registerAction({
  id: 'plugins.dev.openLog',
  title: 'Developer: Open Plugin Log',
  category: 'Plugins',
  enabled: developerMode,
  run: async () => (await import('./commands')).openLogCommand(),
});

/** Deferred, idle, once per session; the 24 h throttle lives in `shouldAutoCheck`. No network when the setting is off. */
function scheduleAutoUpdateCheck(): void {
  if (typeof window === 'undefined') return;
  setTimeout(() => {
    if (getSetting<boolean>('plugins.autoCheckUpdates') !== true || document.visibilityState === 'hidden') return;
    scheduleIdle(() => void (async () => (await import('./commands')).autoUpdateCheck())().catch(() => undefined), 5000);
  }, AUTO_CHECK_BOOT_DELAY_MS);
}

/** Subscribes (once, idle) to “file opened” for plugin suggestions; nothing is loaded until the first file of an unknown type. */
function scheduleRecommendations(): void {
  if (typeof window === 'undefined') return;
  scheduleIdle(() => {
    void import('@/features/editor/service/EditorService').then(({ EditorService }) => {
      EditorService.onDidOpen((e) => {
        if (getSetting<boolean>('plugins.suggestPlugins') !== true) return;
        void import('./commands').then((m) => m.suggestForFile(e.path)).catch(() => undefined);
      });
    });
  }, 4000);
}

scheduleAutoUpdateCheck();
scheduleRecommendations();
