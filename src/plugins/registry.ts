import type { IdePlugin } from './api';

const plugins = new Map<string, IdePlugin>();
const ID_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

function requireText(value: unknown, field: string, id: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid plugin manifest (${id}): ${field} must be a non-empty string.`);
  }
}

export function registerPlugin(plugin: IdePlugin): void {
  if (!plugin || typeof plugin !== 'object' || !plugin.manifest) {
    throw new Error('Invalid plugin: a manifest is required.');
  }

  const manifest = plugin.manifest;
  const id = manifest.id;

  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new Error(`Invalid plugin id: ${String(id)}`);
  }
  if (plugins.has(id)) {
    throw new Error(`Duplicate plugin: ${id}`);
  }
  if (manifest.apiVersion !== 1) {
    throw new Error(`Unsupported plugin API version: ${id}`);
  }

  requireText(manifest.name, 'name', id);
  requireText(manifest.version, 'version', id);
  requireText(manifest.publisher, 'publisher', id);
  requireText(manifest.description, 'description', id);
  requireText(manifest.icon, 'icon', id);
  requireText(manifest.readme, 'readme', id);

  if (manifest.kind !== 'builtin' && manifest.kind !== 'extension') {
    throw new Error(`Invalid plugin kind: ${id}`);
  }
  if (!Array.isArray(manifest.permissions) ||
      manifest.permissions.some(permission => typeof permission !== 'string' || permission.trim().length === 0)) {
    throw new Error(`Invalid plugin permissions: ${id}`);
  }
  if (typeof plugin.activate !== 'function') {
    throw new Error(`Plugin activation function is missing: ${id}`);
  }

  plugins.set(id, plugin);
}

export function getPlugins(): IdePlugin[] {
  return [...plugins.values()];
}

/** Removes an installed extension from the in-memory registry. Built-ins are immutable. */
export function unregisterPlugin(id: string): void {
  const plugin = plugins.get(id);
  if (plugin?.manifest.kind !== 'extension') {
    throw new Error(`Only installed extensions can be unregistered: ${id}`);
  }
  plugins.delete(id);
}
