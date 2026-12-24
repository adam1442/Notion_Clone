import { getSetting, onDidChange } from '@/features/settings/api';
import { registerSettings } from '@/features/settings/registry';
import { createLogger } from '@/core/log';
import { setFileAssociations } from '@/features/editor/languages/languageRegistry';

/**
 * Plugin platform entry for the application. This module is tiny on purpose: everything else (host, sandbox,
 * packaging, Monaco bridge) lives in a lazily loaded chunk that is only fetched by `startPluginHost()`.
 */
const log = createLogger('plugins');
const CATEGORY = ['Tools', 'Plugins'];

registerSettings([
  {
    key: 'plugins.allowCodePlugins',
    type: 'boolean',
    default: false,
    title: 'Allow code plugins',
    description: 'Lets plugins that ship JavaScript run in a sandboxed worker. Every such plugin still needs your explicit permission consent. Leave off unless you develop or trust a plugin.',
    category: CATEGORY,
    scope: 'app',
    group: 'Security',
  },
  {
    key: 'plugins.safeMode',
    type: 'boolean',
    default: false,
    title: 'Plugin safe mode',
    description: 'Only core built-in plugins run; declarative and code plugins are blocked. (Creating the file data/plugins/SAFE_MODE does the same even when the settings cannot be read.)',
    category: CATEGORY,
    scope: 'app',
    group: 'Security',
    restartRequired: true,
  },
  {
    key: 'files.associations',
    type: 'custom',
    default: {},
    title: 'File associations',
    description: 'Maps file names or extensions (".inc", "*.vert", "Makefile.inc") to language ids. Overrides plugin conflicts.',
    category: ['Editor', 'File Types'],
    scope: 'app',
    // Edited through the Plugin Manager / settings.json import for now; a dedicated editor page is Agent 03's.
    visibleWhen: () => false,
  },
]);

const applyAssociations = (): void => setFileAssociations(getSetting<Record<string, string>>('files.associations'));
applyAssociations();
onDidChange('files.associations', applyAssociations);

/** Called by the boot sequence after `platformReady` and `hydrateSettings`. Never rejects. Resolves once the enabled built-in plugins are active. */
export function startPluginHost(): Promise<void> {
  applyAssociations(); // settings are hydrated now
  return import('./app/boot')
    .then((m) => m.bootPluginHost())
    .then(() => undefined)
    .catch(async (e) => {
      // The editor must never lose its features because the plugin platform failed: run the built-ins without the host.
      log.error(`plugin host failed to start, activating built-in features directly: ${e instanceof Error ? e.message : String(e)}`);
      await (await import('./builtin/fallback')).activateBuiltinsWithoutHost();
    });
}
