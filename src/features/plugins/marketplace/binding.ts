/**
 * Lazy binding of the marketplace to the running app (loaded on first use of the Marketplace tab, an update check or a
 * Developer command — never at startup). Everything pure lives in `src/plugins/catalog` and `src/plugins/install`.
 */
import { platformReady } from '@/app/services';
import { APP_VERSION } from '@/app/version';
import { getSetting, setSetting } from '@/features/settings/api';
import { join } from '@/platform/path';
import { compareVersions, getPluginHost, inspectPluginPackage, usePluginStore, type InspectedPackage, type PluginRecord } from '@/plugins';
import { Marketplace } from '@/plugins/catalog/marketplace';
import { DEFAULT_REGISTRY_URL, RegistryClient, resolveRegistrySources, type CatalogItem, type RegistrySource } from '@/plugins/catalog/client';
import { runInstall, type InstallDeps, type InstallOutcome, type InstallProgress, type ConsentDecision, type ConsentRequest } from '@/plugins/install/pipeline';
import { verifyEd25519Signature } from '@/plugins/install/signature';
import { parseMarketplaceState, shouldAutoCheck, silentUpdateConfirm, type MarketplaceState, type PluginUpdate } from '@/plugins/install/updates';
import { sha256Hex } from '@/plugins/packaging/kplugin';
import { notify } from '@/state/notifications.store';
import { showInstallReview } from '../dialogs';
import { forgetPluginIcons } from '../assets';
import { setPluginUpdates, setVerifiedPublishers } from '../store';
import { createRegistryIo, REGISTRY_URL_OVERRIDE } from './io';

interface Runtime {
  marketplace: Marketplace;
  appDataDir: string;
  statePath: string;
}

let runtime: Promise<Runtime> | null = null;

export const registrySources = (): RegistrySource[] =>
  resolveRegistrySources(getSetting('plugins.registries'), getSetting('plugins.extraRegistries'), { url: REGISTRY_URL_OVERRIDE ?? DEFAULT_REGISTRY_URL });

const installedForUpdates = () =>
  usePluginStore
    .getState()
    .plugins.filter((p) => p.source !== 'builtin')
    .map((p) => ({ id: p.id, version: p.version, pinned: p.pinned, source: p.source, consent: p.consent }));

export function getRuntime(): Promise<Runtime> {
  runtime ??= (async () => {
    const platform = await platformReady;
    const { appDataDir } = await platform.system.info();
    const io = createRegistryIo(platform, appDataDir);
    const client = new RegistryClient(io);
    const marketplace = new Marketplace({
      client,
      sources: registrySources,
      appVersion: APP_VERSION,
      installed: installedForUpdates,
      http: async (o) => {
        const reply = await platform.http.request({ url: o.url, timeoutMs: o.timeoutMs });
        return { status: reply.status, headers: reply.headers, body: reply.body };
      },
      install: (item, version, progress, signal) => installItem(item, version, progress, signal, 'interactive'),
      now: () => Date.now(),
    });
    return { marketplace, appDataDir, statePath: join(appDataDir, 'plugins', 'cache', 'marketplace-state.json') };
  })();
  return runtime;
}

export async function getMarketplace(): Promise<Marketplace> {
  return (await getRuntime()).marketplace;
}

/* ------------------------------------------------------------------------------------------------ state file */

export async function readState(): Promise<MarketplaceState> {
  const rt = await getRuntime();
  const platform = await platformReady;
  const exists = await platform.fs.stat(rt.statePath);
  return parseMarketplaceState(exists ? new TextDecoder().decode(await platform.fs.readBytes(rt.statePath)) : null);
}

export async function writeState(patch: Partial<MarketplaceState>): Promise<void> {
  const rt = await getRuntime();
  const platform = await platformReady;
  const next = { ...(await readState()), ...patch };
  await platform.fs.mkdir(join(rt.appDataDir, 'plugins', 'cache'), true);
  await platform.fs.writeBytes(rt.statePath, new TextEncoder().encode(JSON.stringify(next)), { atomic: true });
}

/* ------------------------------------------------------------------------------------------------ installing */

async function buildDeps(item: CatalogItem, mode: 'interactive' | 'silent'): Promise<InstallDeps> {
  const platform = await platformReady;
  const rt = await getRuntime();
  const host = await getPluginHost();
  const local = item.origin === 'local';
  const registryFolder = item.registry.url.replace(/\\/g, '/').replace(/\/[^/]*\.json$/i, '');
  return {
    appVersion: APP_VERSION,
    stagingDir: join(rt.appDataDir, 'cache', 'updates'),
    host: { get: (id) => host.get(id), install: (bytes, opts) => host.install(bytes, opts), rollback: (id) => host.rollback(id) },
    download: (o) => {
      if (!platform.updater) throw new Error('Downloading from a registry needs the desktop app (the browser preview cannot download files). Use a local registry folder instead.');
      return platform.updater.download(o);
    },
    readLocalPackage: local ? (relative) => platform.fs.readBytes(join(registryFolder, relative)) : undefined,
    readFile: (p) => platform.fs.readBytes(p),
    removeFile: async (p) => {
      if (await platform.fs.stat(p)) await platform.fs.remove(p);
    },
    mkdir: (p) => platform.fs.mkdir(p, true),
    inspect: (bytes) => inspectPluginPackage(bytes),
    sha256: sha256Hex,
    verifySignature: verifyEd25519Signature,
    confirm: mode === 'silent' ? async (req) => silentUpdateConfirm(req) : reviewWithDialog,
  };
}

/** Adapts the Plugin Manager's review dialog (which drives the install itself) to the pipeline's `confirm`. */
async function reviewWithDialog(req: ConsentRequest): Promise<ConsentDecision | null> {
  const host = await getPluginHost();
  let decision: ConsentDecision | null = null;
  await showInstallReview({
    pkg: req.pkg as InspectedPackage,
    existing: req.existing ? host.get(req.existing.id) : undefined,
    codePluginsAllowed: getSetting<boolean>('plugins.allowCodePlugins') === true,
    compare: compareVersions,
    run: async (d) => {
      if (d.enableCodePlugins) setSetting('plugins.allowCodePlugins', true);
      decision = { consent: d.consent, enableCodePlugins: d.enableCodePlugins };
    },
  });
  return decision;
}

export async function installItem(item: CatalogItem, version: string | undefined, progress: (p: InstallProgress) => void, signal: AbortSignal, mode: 'interactive' | 'silent'): Promise<InstallOutcome> {
  const deps = await buildDeps(item, mode);
  const outcome = await runInstall({ plugin: item.plugin, version, isLocalRegistry: item.origin === 'local' }, deps, progress, signal);
  forgetPluginIcons(outcome.id);
  return outcome;
}

/* ------------------------------------------------------------------------------------------------ updates */

function publishVerified(): void {
  void getMarketplace().then((m) => setVerifiedPublishers(m.allItems().filter((i) => i.verified).map((i) => i.plugin.publisher.name)));
}

/** Manual (`manual = true`, always runs, bypasses the cache TTL) or automatic (≤ once per 24 h) check. Check only. */
export async function checkForUpdates(manual: boolean): Promise<PluginUpdate[] | null> {
  const m = await getMarketplace();
  const state = await readState();
  if (!manual && !shouldAutoCheck({ enabled: getSetting<boolean>('plugins.autoCheckUpdates') === true, lastCheckAt: state.lastUpdateCheckAt, now: Date.now() })) return null;
  const updates = await m.checkForUpdates(manual);
  setPluginUpdates(updates.map((u) => ({ id: u.id, installedVersion: u.installedVersion, latestVersion: u.latestVersion })));
  publishVerified();
  await writeState({ lastUpdateCheckAt: Date.now() });
  return updates;
}

export async function updateAll(updates: readonly PluginUpdate[], mode: 'interactive' | 'silent'): Promise<{ updated: string[]; skipped: string[] }> {
  const m = await getMarketplace();
  const updated: string[] = [];
  const skipped: string[] = [];
  for (const u of updates) {
    const item = m.getItem(u.key);
    if (!item) continue;
    try {
      await installItem(item, u.latestVersion, () => undefined, new AbortController().signal, mode);
      updated.push(u.id);
    } catch (e) {
      skipped.push(`${u.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { updated, skipped };
}

export async function rollbackPlugin(id: string): Promise<void> {
  const host = await getPluginHost();
  const record = host.get(id);
  if (!record?.previousVersion) {
    notify({ kind: 'info', title: 'Nothing to roll back', message: `${id} has no previous version.`, group: 'general', timeoutMs: 4000 });
    return;
  }
  const from = record.version;
  await host.rollback(id);
  forgetPluginIcons(id);
  notify({ kind: 'success', title: `Rolled back ${record.manifest.displayName}`, message: `${from} → ${host.get(id)?.version ?? record.previousVersion}`, group: 'general', timeoutMs: 5000 });
}
