import type * as Monaco from 'monaco-editor';
import type { IdePlugin, PluginRecord } from './api';
import { getPlugins, unregisterPlugin } from './registry';
import { uninstallKPlugin } from './packages/store';

const STORAGE_KEY = 'kekenik.plugins.disabled.v1';
type Disposable = { dispose(): void };

const active = new Map<string, Disposable[]>();
const activating = new Map<string, Promise<void>>();
const errors = new Map<string, string>();

function getDisabledIds(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(
      Array.isArray(stored)
        ? stored.filter((value): value is string => typeof value === 'string')
        : [],
    );
  } catch {
    return new Set();
  }
}

function persistDisabledIds(ids: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // The plugin host remains usable when browser storage is unavailable.
  }
}

function disposeAll(resources: Disposable[]): void {
  for (const resource of [...resources].reverse()) {
    try {
      resource.dispose();
    } catch (error) {
      console.error('[plugins] failed to dispose a plugin resource', error);
    }
  }
}

export function pluginRecords(): PluginRecord[] {
  const disabledIds = getDisabledIds();
  return getPlugins().map(plugin => {
    const id = plugin.manifest.id;
    return {
      manifest: plugin.manifest,
      state: errors.has(id) ? 'error' : disabledIds.has(id) ? 'disabled' : 'enabled',
      error: errors.get(id),
    };
  });
}

async function activateOne(plugin: IdePlugin, monaco: typeof Monaco): Promise<void> {
  const id = plugin.manifest.id;
  if (active.has(id)) return;

  const pending = activating.get(id);
  if (pending) {
    await pending;
    return;
  }

  const resources: Disposable[] = [];
  const activation = (async () => {
    try {
      await plugin.activate({
        monaco,
        subscriptions: {
          add(resource) {
            if (!resource || typeof resource.dispose !== 'function') {
              throw new Error(`Plugin "${id}" registered an invalid disposable resource.`);
            }
            resources.push(resource);
          },
        },
      });
      active.set(id, resources);
      errors.delete(id);
    } catch (error) {
      disposeAll(resources);
      const message = error instanceof Error ? error.message : String(error);
      errors.set(id, message);
      throw error;
    }
  })();

  activating.set(id, activation);
  try {
    await activation;
  } finally {
    if (activating.get(id) === activation) activating.delete(id);
  }
}

async function deactivateOne(plugin: IdePlugin): Promise<void> {
  const id = plugin.manifest.id;
  const pending = activating.get(id);
  if (pending) {
    try { await pending; } catch { /* Activation failure is already recorded. */ }
  }

  try {
    await plugin.deactivate?.();
  } finally {
    disposeAll(active.get(id) ?? []);
    active.delete(id);
    errors.delete(id);
  }
}

export async function activatePlugins(monaco: typeof Monaco): Promise<void> {
  const disabledIds = getDisabledIds();
  for (const plugin of getPlugins()) {
    if (disabledIds.has(plugin.manifest.id)) continue;
    try {
      await activateOne(plugin, monaco);
    } catch (error) {
      console.error('[plugins] activation failed:', plugin.manifest.id, error);
    }
  }
}

export async function setPluginEnabled(
  id: string,
  enabled: boolean,
  monaco?: typeof Monaco,
): Promise<void> {
  const plugin = getPlugins().find(candidate => candidate.manifest.id === id);
  if (!plugin) throw new Error(`Unknown plugin: ${id}`);

  const disabledIds = getDisabledIds();
  if (!enabled) {
    disabledIds.add(id);
    persistDisabledIds(disabledIds);
    await deactivateOne(plugin);
    return;
  }

  // Do not persist an enabled state until activation can actually be attempted.
  if (!monaco) {
    throw new Error('Editor runtime is not ready; reopen Plugins settings and try again.');
  }

  disabledIds.delete(id);
  persistDisabledIds(disabledIds);
  await activateOne(plugin, monaco);
}

/** Removes an installed declarative extension and disposes its active Monaco providers. */
export async function uninstallPlugin(id: string): Promise<void> {
  const plugin = getPlugins().find(candidate => candidate.manifest.id === id);
  if (!plugin || plugin.manifest.kind !== 'extension') {
    throw new Error(`Only installed extensions can be uninstalled: ${id}`);
  }

  // Persist removal first. If storage fails, leave the in-memory plugin untouched.
  uninstallKPlugin(id);
  const disabledIds = getDisabledIds();
  disabledIds.delete(id);
  persistDisabledIds(disabledIds);

  try {
    await deactivateOne(plugin);
  } finally {
    unregisterPlugin(id);
  }
}
