import type { KPluginPackage } from './schema';
import { parseKPlugin, serializeKPlugin } from './schema';

const STORAGE_KEY = 'kekenik.plugins.packages.v1';
const MAX_TOTAL_BYTES = 1024 * 1024;

export function getInstalledPackages(): KPluginPackage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: KPluginPackage[] = [];
    for (const item of parsed) {
      try { valid.push(parseKPlugin(JSON.stringify(item))); } catch (error) {
        console.warn('[plugins] ignoring an invalid installed package', error);
      }
    }
    return valid;
  } catch (error) {
    console.warn('[plugins] package storage is unavailable', error);
    return [];
  }
}

export function installKPlugin(source: string): KPluginPackage {
  const pkg = parseKPlugin(source);
  const installed = getInstalledPackages();
  if (installed.some(item => item.manifest.id === pkg.manifest.id)) {
    throw new Error(`Plugin "${pkg.manifest.id}" is already installed. Uninstall it before installing another version.`);
  }
  const existingExtensions = new Set(installed.flatMap(item => item.contributes.languages.flatMap(language => language.extensions)));
  for (const language of pkg.contributes.languages) {
    for (const extension of language.extensions) {
      if (existingExtensions.has(extension)) throw new Error(`File extension "${extension}" is already provided by another installed plugin.`);
    }
  }
  const next = [...installed, pkg];
  const serialized = JSON.stringify(next);
  if (new TextEncoder().encode(serialized).byteLength > MAX_TOTAL_BYTES) throw new Error('Installed plugin storage limit reached (1 MiB).');
  try { localStorage.setItem(STORAGE_KEY, serialized); }
  catch { throw new Error('Could not save the plugin. Browser storage may be full or unavailable.'); }
  return pkg;
}

export function uninstallKPlugin(id: string): void {
  const next = getInstalledPackages().filter(pkg => pkg.manifest.id !== id);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
  catch { throw new Error('Could not update installed plugin storage.'); }
}

export function installedLanguageIdForExtension(extension: string): string | undefined {
  const normalized = extension.toLowerCase();
  for (const pkg of getInstalledPackages()) {
    for (const language of pkg.contributes.languages) {
      if (language.extensions.includes(normalized)) {
        return `ext_${pkg.manifest.id.replace(/\./g, '_d').replace(/-/g, '_h')}_${language.id}`;
      }
    }
  }
  return undefined;
}

export function installedLanguageInfo(id: string): { id: string; label: string; iconName: string } | undefined {
  for (const pkg of getInstalledPackages()) {
    for (const language of pkg.contributes.languages) {
      const languageId = \`ext_\${pkg.manifest.id.replace(/\./g, '_d').replace(/-/g, '_h')}_\${language.id}\`;
      if (languageId === id) {
        return { id, label: language.name, iconName: \`a\${language.extensions[0]}\` };
      }
    }
  }
  return undefined;
}

export function exportKPlugin(pkg: KPluginPackage): string {
  return serializeKPlugin(pkg);
}
