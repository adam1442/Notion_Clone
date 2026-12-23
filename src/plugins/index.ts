/**
 * Narrow facade of the plugin platform. The rest of the application imports ONLY this module — never
 * `plugins/host/*`, `plugins/sandbox/*` or `plugins/app/*`. Everything heavy is reached through dynamic `import()`.
 */
export { startPluginHost } from './register';
export { usePluginStore, selectPlugins, selectPlugin, selectActiveCount, selectNeedsReload } from './host/store';
export type { PluginRecord, PluginStatus, PluginChangeEvent, BuiltinPlugin } from './host/types';
export type { PluginManifest } from './packaging/manifestTypes';
export type * from './api/types';

/** The host singleton (loads the host chunk on first use). Rejects until `startPluginHost()` has run. */
export async function getPluginHost(): Promise<import('./host/pluginHost').PluginHost> {
  const { bootPluginHost } = await import('./app/boot');
  return bootPluginHost();
}
