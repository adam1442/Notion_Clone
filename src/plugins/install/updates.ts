/**
 * Update logic (pure): which installed plugins have a newer compatible version, when to check automatically, how a
 * silent update decides whether it needs the user, and the small persisted marketplace state (last check, dismissed
 * recommendations). Nothing here talks to the network.
 */
import type { Permission } from '../api/types';
import type { CatalogItem } from '../catalog/client';
import { pickVersion, type RegistryPlugin } from '../catalog/registry';
import { compare, satisfies } from '../semver';
import type { ConsentDecision, ConsentRequest } from './pipeline';

export const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** The automatic check never runs earlier than this after boot, and only when the app is idle. */
export const AUTO_CHECK_BOOT_DELAY_MS = 30_000;

export interface InstalledForUpdate {
  id: string;
  version: string;
  pinned: boolean;
  source: string;
  consent?: { permissions: readonly Permission[] };
}

export interface PluginUpdate {
  id: string;
  installedVersion: string;
  latestVersion: string;
  /** Key of the catalog item that offers it (see `mergeRegistries`). */
  key: string;
  registryId: string;
  changelogUrl?: string;
  addedPermissions: Permission[];
}

/** Only registry-installed, unpinned plugins with a strictly newer, compatible version. First registry that has the id wins. */
export function computeUpdates(installed: readonly InstalledForUpdate[], items: readonly CatalogItem[], appVersion: string): PluginUpdate[] {
  const byId = new Map<string, CatalogItem>();
  for (const item of items) if (!byId.has(item.plugin.id)) byId.set(item.plugin.id, item);
  const out: PluginUpdate[] = [];
  for (const p of installed) {
    if (p.source !== 'registry' || p.pinned) continue;
    const item = byId.get(p.id);
    if (!item) continue;
    const picked = pickVersion(item.plugin, appVersion, { satisfies }).version;
    if (!picked || compare(picked.version, p.version) <= 0) continue;
    out.push({
      id: p.id,
      installedVersion: p.version,
      latestVersion: picked.version,
      key: item.key,
      registryId: item.registry.id,
      ...(picked.changelogUrl ? { changelogUrl: picked.changelogUrl } : {}),
      addedPermissions: picked.permissions.filter((perm) => !p.consent?.permissions.includes(perm)),
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Manual checks always run; automatic ones at most every 24 h (a clock set backwards counts as “due”). */
export function shouldAutoCheck(opts: { enabled: boolean; lastCheckAt: number | undefined; now: number }): boolean {
  if (!opts.enabled) return false;
  if (opts.lastCheckAt === undefined) return true;
  const age = opts.now - opts.lastCheckAt;
  return age < 0 || age >= AUTO_CHECK_INTERVAL_MS;
}

/**
 * Confirmation for UNATTENDED updates (`plugins.autoUpdate` / “Update all”): approves only when the new version asks
 * for nothing the user has not already granted. Anything else returns `null` and the plugin is left alone.
 */
export function silentUpdateConfirm(req: ConsentRequest): ConsentDecision | null {
  if (!req.existing || req.addedPermissions.length > 0) return null;
  return { consent: [...req.version.permissions] };
}

/* ------------------------------------------------------------------------------------------ persisted state */

export interface MarketplaceState {
  lastUpdateCheckAt?: number;
  /** File extensions / names for which the user clicked “Don't ask again”. */
  dismissedRecommendations: string[];
  /** `<id>` of plugins the user dismissed the “Enable?” suggestion for. */
  dismissedEnable: string[];
}

export const EMPTY_STATE: MarketplaceState = { dismissedRecommendations: [], dismissedEnable: [] };

export function parseMarketplaceState(text: string | null): MarketplaceState {
  if (!text) return { ...EMPTY_STATE };
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null) return { ...EMPTY_STATE };
    const r = raw as Record<string, unknown>;
    const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 500) : []);
    return {
      ...(typeof r.lastUpdateCheckAt === 'number' && Number.isFinite(r.lastUpdateCheckAt) ? { lastUpdateCheckAt: r.lastUpdateCheckAt } : {}),
      dismissedRecommendations: strings(r.dismissedRecommendations),
      dismissedEnable: strings(r.dismissedEnable),
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

/* ------------------------------------------------------------------------------------------ recommendations */

export interface Recommendation {
  plugin: RegistryPlugin;
  /** What matched: `.abc` or an exact file name. */
  trigger: string;
}

function fileParts(path: string): { name: string; ext: string } {
  const name = (path.replace(/\\/g, '/').split('/').pop() ?? '').toLowerCase();
  const dot = name.lastIndexOf('.');
  return { name, ext: dot > 0 ? name.slice(dot) : '' };
}

/**
 * Registry plugins that recommend themselves for `path`, minus installed and dismissed ones. Deprecated plugins are
 * never suggested; the first registry order wins on equal ids (callers pass `items` already merged).
 */
export function findRecommendations(items: readonly CatalogItem[], path: string, opts: { installed: ReadonlySet<string>; dismissed: ReadonlySet<string> }): Recommendation[] {
  const { name, ext } = fileParts(path);
  const out: Recommendation[] = [];
  const seen = new Set<string>();
  for (const { plugin } of items) {
    if (opts.installed.has(plugin.id) || plugin.deprecated || seen.has(plugin.id)) continue;
    const trigger = ext && plugin.recommendations.fileExtensions.includes(ext) ? ext : plugin.recommendations.fileNames.includes(name) ? name : undefined;
    if (!trigger || opts.dismissed.has(trigger)) continue;
    seen.add(plugin.id);
    out.push({ plugin, trigger });
  }
  return out;
}
