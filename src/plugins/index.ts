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

/** A package that was read and validated but not installed yet (the review dialog shows it). */
export interface InspectedPackage {
  manifest: import('./packaging/manifestTypes').PluginManifest;
  /** Package files by relative path (README, icon, changelog, images). */
  files: ReadonlyMap<string, Uint8Array>;
  sha256: string;
  warnings: string[];
}

/** Reads and validates `.kplugin` bytes without touching the installation. Throws an `Error` whose message names the file/field. */
export async function inspectPluginPackage(bytes: Uint8Array): Promise<InspectedPackage> {
  const { readKPlugin, PackageError } = await import('./packaging/kplugin');
  try {
    const contents = await readKPlugin(bytes);
    return { manifest: contents.manifest, files: contents.files, sha256: contents.sha256, warnings: contents.warnings.map((w) => `${w.path}: ${w.message}`) };
  } catch (e) {
    if (e instanceof PackageError) throw new Error(e.message);
    throw e;
  }
}

/** `PluginError` without importing the host chunk: errors from the host carry a stable `code`. */
export function pluginErrorCode(e: unknown): string | undefined {
  return e instanceof Error && e.name === 'PluginError' ? (e as Error & { code?: string }).code : undefined;
}

export { compare as compareVersions } from './semver';
export { PERMISSIONS } from './api/types';
