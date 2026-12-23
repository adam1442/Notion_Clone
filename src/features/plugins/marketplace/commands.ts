import { platformReady } from '@/app/services';
import { chooseDialog } from '@/features/project/dialogs';
import { languageIdForPath } from '@/features/editor/languages/languageRegistry';
import { getSetting } from '@/features/settings/api';
import { useSettingsDialog } from '@/features/settings/dialogStore';
import { basename, extname } from '@/platform/path';
import { getPluginHost, usePluginStore, type PluginRecord } from '@/plugins';
import { notify } from '@/state/notifications.store';
import { setUi } from '../store';
import { checkForUpdates, getMarketplace, installItem, readState, rollbackPlugin, updateAll, writeState } from './binding';

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/* ------------------------------------------------------------------------------------------ updates */

export async function checkUpdatesCommand(): Promise<void> {
  try {
    const updates = (await checkForUpdates(true)) ?? [];
    if (updates.length === 0) {
      notify({ kind: 'success', title: 'All plugins are up to date', group: 'general', timeoutMs: 3000 });
      return;
    }
    notify({
      kind: 'info',
      title: `${updates.length} plugin update${updates.length === 1 ? '' : 's'} available`,
      message: updates.map((u) => `${u.id} ${u.installedVersion} → ${u.latestVersion}`).join('\n'),
      actions: [{ label: 'Update all', run: () => void updateAllCommand() }],
      timeoutMs: 0,
      group: 'general',
    });
  } catch (e) {
    notify({ kind: 'error', title: 'Could not check for plugin updates', message: errorText(e), group: 'general' });
  }
}

export async function updateAllCommand(): Promise<void> {
  const updates = (await (await getMarketplace()).checkForUpdates(false)).slice();
  if (updates.length === 0) {
    notify({ kind: 'info', title: 'No plugin updates', group: 'general', timeoutMs: 3000 });
    return;
  }
  const { updated, skipped } = await updateAll(updates, 'interactive');
  await checkForUpdates(true).catch(() => undefined);
  notify({
    kind: skipped.length ? 'warning' : 'success',
    title: `Updated ${updated.length} plugin${updated.length === 1 ? '' : 's'}`,
    ...(skipped.length ? { message: skipped.join('\n') } : {}),
    group: 'general',
    timeoutMs: skipped.length ? 0 : 5000,
  });
}

/** Deferred background check: check only, unless the user opted into `plugins.autoUpdate` (and then only permission-neutral updates). */
export async function autoUpdateCheck(): Promise<void> {
  const updates = await checkForUpdates(false);
  if (!updates || updates.length === 0) return;
  if (getSetting<boolean>('plugins.autoUpdate') === true) {
    const { updated } = await updateAll(updates, 'silent');
    if (updated.length) notify({ kind: 'success', title: `Updated ${updated.length} plugin${updated.length === 1 ? '' : 's'}`, message: updated.join(', '), group: 'general', timeoutMs: 6000 });
    await checkForUpdates(true).catch(() => undefined);
    return;
  }
  notify({
    kind: 'info',
    title: `${updates.length} plugin update${updates.length === 1 ? '' : 's'} available`,
    actions: [{ label: 'Review', run: () => openMarketplace() }],
    timeoutMs: 8000,
    group: 'general',
    doNotShowAgain: 'plugins.updatesAvailable',
  });
}

function openMarketplace(): void {
  setUi({ tab: 'updates' });
  useSettingsDialog.getState().show(['Plugins']);
}

export async function rollbackCommand(): Promise<void> {
  const candidates = usePluginStore.getState().plugins.filter((p) => p.previousVersion && p.source !== 'builtin');
  if (candidates.length === 0) {
    notify({ kind: 'info', title: 'No plugin has a previous version to roll back to', group: 'general', timeoutMs: 4000 });
    return;
  }
  const id = await chooseDialog({
    title: 'Roll back plugin',
    options: candidates.map((p) => ({ id: p.id, label: p.manifest.displayName, detail: `${p.version} → ${p.previousVersion}` })),
    okLabel: 'Roll back',
  });
  if (id) await rollbackPlugin(id).catch((e) => notify({ kind: 'error', title: 'Rollback failed', message: errorText(e), group: 'general' }));
}

/* ------------------------------------------------------------------------------------------ developer mode */

export async function loadFolderCommand(): Promise<void> {
  const platform = await platformReady;
  const folder = await platform.dialog.pickFolder({ title: 'Select a plugin folder (contains plugin.json)' });
  if (!folder) return;
  try {
    const host = await getPluginHost();
    const record = await host.installFromFolder(folder, { watch: true });
    notify({ kind: 'success', title: `Loaded ${record.manifest.displayName} from folder`, message: 'Changes are reloaded automatically. Errors appear in the plugin’s Runtime tab.', group: 'general', timeoutMs: 6000 });
  } catch (e) {
    notify({ kind: 'error', title: 'Could not load the plugin folder', message: errorText(e), group: 'general', timeoutMs: 0 });
  }
}

async function pickDevPlugin(title: string): Promise<PluginRecord | undefined> {
  const dev = usePluginStore.getState().plugins.filter((p) => p.source === 'dev-folder');
  if (dev.length === 0) {
    notify({ kind: 'info', title: 'No plugin was loaded from a folder', message: 'Run “Developer: Load Plugin from Folder…” first.', group: 'general', timeoutMs: 4000 });
    return undefined;
  }
  if (dev.length === 1) return dev[0];
  const id = await chooseDialog({ title, options: dev.map((p) => ({ id: p.id, label: p.manifest.displayName, detail: p.version })) });
  return dev.find((p) => p.id === id);
}

export async function reloadPluginCommand(): Promise<void> {
  const record = await pickDevPlugin('Reload plugin');
  if (!record) return;
  try {
    await (await getPluginHost()).reload(record.id);
    notify({ kind: 'success', title: `Reloaded ${record.manifest.displayName}`, group: 'general', timeoutMs: 2500 });
  } catch (e) {
    notify({ kind: 'error', title: `Reload failed: ${record.manifest.displayName}`, message: errorText(e), group: 'general' });
  }
}

export async function openLogCommand(): Promise<void> {
  const all = usePluginStore.getState().plugins.filter((p) => p.source !== 'builtin');
  const dev = all.filter((p) => p.source === 'dev-folder');
  const pool = dev.length ? dev : all;
  let record: PluginRecord | undefined = pool.length === 1 ? pool[0] : undefined;
  if (!record && pool.length > 1) {
    const id = await chooseDialog({ title: 'Open plugin log', options: pool.map((p) => ({ id: p.id, label: p.manifest.displayName, detail: p.version })) });
    record = pool.find((p) => p.id === id);
  }
  if (!record) return;
  setUi({ tab: 'installed', selectedId: record.id, detailTab: 'runtime' });
  useSettingsDialog.getState().show(['Plugins']);
}

/* ------------------------------------------------------------------------------------------ recommendations */

const suggestedThisSession = new Set<string>();

/** One suggestion per trigger per session; a persisted “Don't ask again” per extension/name. */
export async function suggestForFile(path: string): Promise<void> {
  if (languageIdForPath(path) !== 'plaintext') return;
  const name = basename(path).toLowerCase();
  const trigger = extname(name) || name;
  if (!trigger || suggestedThisSession.has(trigger)) return;
  const state = await readState();
  const dismissed = new Set(state.dismissedRecommendations);
  if (dismissed.has(trigger)) return;

  // 1) installed but disabled plugins that recommend themselves
  const disabled = usePluginStore.getState().plugins.find((p) => !p.enabled && p.source !== 'builtin' && (p.manifest.recommendations.fileExtensions.includes(extname(name)) || p.manifest.recommendations.fileNames.includes(name)));
  if (disabled && !state.dismissedEnable.includes(disabled.id)) {
    suggestedThisSession.add(trigger);
    notify({
      kind: 'info',
      title: `${disabled.manifest.displayName} supports ${trigger} files`,
      message: 'The plugin is installed but disabled.',
      actions: [
        { label: 'Enable', run: () => void getPluginHost().then((h) => h.enable(disabled.id)) },
        { label: 'Don’t ask again', run: () => void writeState({ dismissedEnable: [...state.dismissedEnable, disabled.id] }) },
      ],
      timeoutMs: 12000,
      group: 'general',
    });
    return;
  }

  // 2) registry plugins (cache / bundled snapshot only — never a network request)
  const market = await getMarketplace();
  await market.ensureLoadedOffline();
  const hit = market.recommend(path, dismissed)[0];
  if (!hit) return;
  suggestedThisSession.add(trigger);
  const item = market.allItems().find((i) => i.plugin === hit.plugin);
  notify({
    kind: 'info',
    title: `${hit.plugin.displayName} supports ${hit.trigger} files`,
    message: hit.plugin.description,
    actions: [
      { label: 'Install', run: () => item && void installItem(item, undefined, () => undefined, new AbortController().signal, 'interactive').catch((e) => notify({ kind: 'error', title: 'Installation failed', message: errorText(e), group: 'general' })) },
      { label: 'Details', run: openMarketplace },
      { label: 'Don’t ask again', run: () => void writeState({ dismissedRecommendations: [...state.dismissedRecommendations, hit.trigger] }) },
    ],
    timeoutMs: 15000,
    group: 'general',
  });
}
