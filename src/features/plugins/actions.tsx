import { platform } from '@/app/services';
import { APP_VERSION } from '@/app/version';
import { getSetting, setSetting } from '@/features/settings/api';
import { useSettingsDialog } from '@/features/settings/dialogStore';
import { confirmDialog } from '@/features/project/dialogs';
import { compareVersions, getPluginHost, inspectPluginPackage, pluginErrorCode, usePluginStore, type PluginRecord } from '@/plugins';
import { notify } from '@/state/notifications.store';
import { forgetPluginIcons } from './assets';
import { buildDiagnostics } from './diagnostics';
import { confirmDisableWithDependents, confirmExternalLink, confirmUninstall, showInstallReview } from './dialogs';
import { isLocked } from './presentation';
import { setPending, setUi, setWorking, usePluginUi, type DetailTab } from './store';
import { S } from './strings';
import { copyText } from './parts';

/** Everything the Plugin Manager *does*. UI components and registered actions call these; none of them throw. */

const PLUGINS_PAGE = ['Plugins'];
const KPLUGIN_EXTENSION = /\.kplugin$/i;

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const nameOf = (id: string): string => usePluginStore.getState().plugins.find((p) => p.id === id)?.manifest.displayName ?? id;

export interface ShowOptions {
  id?: string;
  detailTab?: DetailTab;
  query?: string;
}

/** Opens Settings ▸ Plugins, optionally on a plugin (`plugins.show <id>`) or with a filter. */
export function showPluginsPage(opts: ShowOptions = {}): void {
  setUi({
    tab: 'installed',
    ...(opts.id !== undefined ? { selectedId: opts.id, detailTab: opts.detailTab ?? 'details', revealRequest: usePluginUi.getState().revealRequest + 1 } : {}),
    ...(opts.query !== undefined ? { query: opts.query } : {}),
  });
  useSettingsDialog.getState().show(PLUGINS_PAGE);
}

/* ----------------------------------------------------------------------------------- enable / disable */

/** Optimistic toggle: the switch flips at once, the host call follows; failures roll back and explain themselves. */
export async function togglePlugin(record: PluginRecord, enable: boolean): Promise<void> {
  if (isLocked(record)) return;
  const id = record.id;
  setPending(id, enable);
  try {
    const host = await getPluginHost();
    if (enable) {
      await host.enable(id);
    } else {
      const result = await host.disable(id);
      if (!result.disabled) {
        if (!(await confirmDisableWithDependents(record, result.dependents))) return;
        await host.disable(id, { cascade: true });
      }
    }
  } catch (e) {
    const code = pluginErrorCode(e);
    notify({
      kind: 'error',
      title: S.toasts.enableFailed(record.manifest.displayName),
      message: errorText(e),
      actions: [
        ...(code === 'code-plugins-disabled' ? [{ label: 'Open plugin settings', run: () => setUi({ tab: 'settings' }) }] : []),
        { label: 'Copy diagnostics', run: () => void copyText(buildDiagnostics({ record, appVersion: APP_VERSION, error: errorText(e) }), 'Diagnostics') },
      ],
      timeoutMs: 0,
      group: 'general',
    });
  } finally {
    setPending(id, null);
  }
}

/** Third-party plugins only; built-ins are never touched. */
export async function setAllThirdParty(enable: boolean): Promise<void> {
  const targets = usePluginStore.getState().plugins.filter((p) => p.manifest.kind !== 'builtin' && p.enabled !== enable);
  if (targets.length === 0) {
    notify({ kind: 'info', title: S.bulk.none, timeoutMs: 3000 });
    return;
  }
  const ok = await confirmDialog({
    title: enable ? S.bulk.enableAllTitle : S.bulk.disableAllTitle,
    message: enable ? S.bulk.enableAllMessage : S.bulk.disableAllMessage,
    confirmLabel: enable ? S.actions.enable : S.actions.disable,
  });
  if (!ok) return;
  const host = await getPluginHost();
  for (const p of targets) {
    setPending(p.id, enable);
    try {
      if (enable) await host.enable(p.id);
      else await host.disable(p.id, { cascade: true });
    } catch (e) {
      notify({ kind: 'error', title: S.toasts.enableFailed(p.manifest.displayName), message: errorText(e), group: 'general' });
    } finally {
      setPending(p.id, null);
    }
  }
}

/* ----------------------------------------------------------------------------------------- uninstall */

export async function uninstallPlugin(record: PluginRecord): Promise<void> {
  if (record.manifest.kind === 'builtin') return;
  const decision = await confirmUninstall(record, record.dependents);
  if (!decision) return;
  setWorking(record.id, true);
  try {
    const host = await getPluginHost();
    await host.uninstall(record.id, { keepData: !decision.deleteData, cascade: record.dependents.length > 0 });
    forgetPluginIcons(record.id);
    if (usePluginUi.getState().selectedId === record.id) setUi({ selectedId: null });
    notify({ kind: 'success', title: S.toasts.uninstalled(record.manifest.displayName), timeoutMs: 3000, group: 'general' });
  } catch (e) {
    notify({ kind: 'error', title: `Could not uninstall ${record.manifest.displayName}`, message: errorText(e), group: 'general' });
  } finally {
    setWorking(record.id, false);
  }
}

/* ------------------------------------------------------------------------------------------- install */

/** Reads a package from disk, shows the review dialog and installs on confirmation. */
export async function installFromPath(path: string): Promise<void> {
  let bytes: Uint8Array;
  try {
    bytes = await platform().fs.readBytes(path);
  } catch (e) {
    notify({ kind: 'error', title: S.toasts.installFailed, message: errorText(e), group: 'general' });
    return;
  }
  await installFromBytes(bytes);
}

export async function installFromBytes(bytes: Uint8Array): Promise<void> {
  let pkg;
  try {
    pkg = await inspectPluginPackage(bytes);
  } catch (e) {
    notify({
      kind: 'error',
      title: S.toasts.installFailed,
      message: errorText(e),
      actions: [{ label: 'Copy diagnostics', run: () => void copyText(buildDiagnostics({ appVersion: APP_VERSION, error: errorText(e) }), 'Diagnostics') }],
      timeoutMs: 0,
      group: 'general',
    });
    return;
  }
  const host = await getPluginHost();
  const existing = host.get(pkg.manifest.id);
  await showInstallReview({
    pkg,
    existing,
    codePluginsAllowed: getSetting<boolean>('plugins.allowCodePlugins') === true,
    compare: compareVersions,
    run: async (decision) => {
      if (decision.enableCodePlugins) setSetting('plugins.allowCodePlugins', true);
      const installed = await host.install(bytes, { source: 'file', consent: decision.consent });
      forgetPluginIcons(installed.id);
      const id = installed.id;
      notify({
        kind: 'success',
        title: S.toasts.installed(installed.manifest.displayName),
        actions: [
          ...(installed.enabled ? [] : [{ label: S.actions.enable, run: () => void togglePluginById(id, true) }]),
          { label: 'Open details', run: () => showPluginsPage({ id }) },
        ],
        timeoutMs: 8000,
        group: 'general',
      });
      setUi({ selectedId: id });
    },
  });
}

async function togglePluginById(id: string, enable: boolean): Promise<void> {
  const record = usePluginStore.getState().plugins.find((p) => p.id === id);
  if (record) await togglePlugin(record, enable);
}

/** Native picker (`.kplugin` filter), then the review flow. */
export async function installFromFile(): Promise<void> {
  const path = await platform().dialog.pickFile({ title: S.pickTitle, filters: [{ name: S.pickFilter, extensions: ['kplugin'] }] });
  if (path) await installFromPath(path);
}

export const isPluginPackageName = (name: string): boolean => KPLUGIN_EXTENSION.test(name);

/** Drag & drop in the browser preview (File objects). Native Tauri drops are routed by the app's drop handler as paths. */
export async function installFromDroppedFile(file: File): Promise<void> {
  if (!isPluginPackageName(file.name)) {
    notify({ kind: 'warning', title: 'Not a plugin package', message: `“${file.name}” is not a .kplugin file.`, timeoutMs: 4000, group: 'general' });
    return;
  }
  await installFromBytes(new Uint8Array(await file.arrayBuffer()));
}

/* -------------------------------------------------------------------------------------- misc commands */

export async function restartPlugin(record: PluginRecord): Promise<void> {
  setWorking(record.id, true);
  try {
    const host = await getPluginHost();
    await host.reload(record.id);
    if (record.enabled && record.manifest.kind !== 'declarative') await host.activate(record.id);
  } catch (e) {
    notify({ kind: 'error', title: `Could not restart ${record.manifest.displayName}`, message: errorText(e), group: 'general' });
  } finally {
    setWorking(record.id, false);
  }
}

export function reloadWindow(): void {
  window.location.reload();
}

export async function pluginsFolder(): Promise<string> {
  const info = await platform().system.info();
  return `${info.appDataDir.replace(/\\/g, '/').replace(/\/+$/, '')}/plugins`;
}

export async function openPluginsFolder(): Promise<void> {
  try {
    await platform().system.revealInOsExplorer(await pluginsFolder());
  } catch (e) {
    notify({ kind: 'error', title: 'Could not open the plugins folder', message: errorText(e), group: 'general' });
  }
}

export async function revealPlugin(record: PluginRecord): Promise<void> {
  if (record.manifest.kind === 'builtin') return;
  try {
    await platform().system.revealInOsExplorer(`${await pluginsFolder()}/installed/${record.id}/${record.version}`);
  } catch (e) {
    notify({ kind: 'error', title: 'Could not reveal the plugin folder', message: errorText(e), group: 'general' });
  }
}

export async function openExternalConfirmed(url: string): Promise<void> {
  if (!(await confirmExternalLink(url))) return;
  try {
    await platform().system.openExternal(url);
  } catch (e) {
    notify({ kind: 'error', title: 'Could not open the link', message: errorText(e), group: 'general' });
  }
}

export const repositoryUrl = (record: PluginRecord): string | undefined => record.manifest.repository ?? record.manifest.homepage;

/** The manifest's `bugs` link, or `<repository>/issues` for GitHub-style repositories. */
export function issuesUrl(record: PluginRecord): string | undefined {
  if (record.manifest.bugs) return record.manifest.bugs;
  const repo = record.manifest.repository;
  return repo && /^https:\/\/(github|gitlab)\.com\//i.test(repo) ? `${repo.replace(/\/+$/, '').replace(/\.git$/, '')}/issues` : undefined;
}

export function toggleSafeMode(): void {
  const next = getSetting<boolean>('plugins.safeMode') !== true;
  setSetting('plugins.safeMode', next);
  notify({
    kind: 'info',
    title: next ? 'Plugin safe mode will be on after a restart' : 'Plugin safe mode will be off after a restart',
    actions: [{ label: S.actions.reloadWindow, run: reloadWindow }],
    timeoutMs: 8000,
    group: 'general',
  });
}
