/**
 * The marketplace model: merges the configured registries, answers Plugin Manager queries (search / details / updates /
 * install) and hands installs to the secure pipeline. Pure of the app: everything environmental is in `MarketplaceDeps`.
 * `src/features/plugins/marketplace/` binds it to `platform()`, the settings and the Plugin Manager UI.
 */
import type { CatalogDetails, CatalogEntry, CatalogPage, CatalogQuery, InstallResult, PluginCatalogSource, Progress, UpdateInfo } from '@/features/plugins/catalog';
import { computeUpdates, findRecommendations, type InstalledForUpdate, type PluginUpdate, type Recommendation } from '../install/updates';
import type { InstallOutcome, InstallProgress } from '../install/pipeline';
import { mergeRegistries, splitCatalogKey, type CatalogItem, type HttpReply, type LoadedRegistry, type RegistryClient, type RegistrySource } from './client';
import { MAX_ICON_BYTES, safeHttpsUrl, type RegistryPlugin } from './registry';
import { buildSearchIndex, parseMarketplaceQuery, searchPlugins, type SearchIndex } from './search';

export interface MarketplaceDeps {
  client: RegistryClient;
  sources(): RegistrySource[];
  appVersion: string;
  installed(): InstalledForUpdate[];
  http(o: { url: string; timeoutMs?: number }): Promise<HttpReply>;
  /** Runs the secure pipeline for one catalog item (the binding supplies review dialog, host, filesystem). */
  install(item: CatalogItem, version: string | undefined, progress: (p: InstallProgress) => void, signal: AbortSignal): Promise<InstallOutcome>;
  now(): number;
}

export interface MarketplaceStatus {
  registries: { id: string; name: string; origin: LoadedRegistry['origin']; plugins: number; error?: string; warnings: number }[];
  /** True when nothing came from the network or the local disk (bundled snapshot / stale cache only). */
  offline: boolean;
}

const README_MAX_CHARS = 256 * 1024;
const ICON_TIMEOUT_MS = 3000;

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export class Marketplace {
  private loaded: LoadedRegistry[] = [];
  private items: CatalogItem[] = [];
  private index: SearchIndex = buildSearchIndex([]);
  private byKey = new Map<string, CatalogItem>();
  private byPlugin = new Map<RegistryPlugin, CatalogItem>();
  private loading: Promise<void> | null = null;
  private readonly icons = new Map<string, Promise<string | undefined>>();
  private readonly readmes = new Map<string, Promise<string | undefined>>();
  private updates: PluginUpdate[] = [];

  constructor(private readonly deps: MarketplaceDeps) {}

  /** Loads (once) or refreshes (`force`) every enabled registry. Concurrent calls share one load. */
  ensureLoaded(force = false): Promise<void> {
    if (this.loading) return this.loading;
    if (this.loaded.length > 0 && !force) return Promise.resolve();
    this.loading = (async () => {
      const loaded = await this.deps.client.loadAll(this.deps.sources(), { force });
      this.setLoaded(loaded);
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  /** Loads from the cache / bundled snapshot only (no network). A no-op when something is already loaded. */
  async ensureLoadedOffline(): Promise<void> {
    if (this.loaded.length > 0 || this.loading) return this.loading ?? undefined;
    this.setLoaded(await this.deps.client.loadAll(this.deps.sources(), { offline: true }));
  }

  setLoaded(loaded: LoadedRegistry[]): void {
    this.loaded = loaded;
    this.items = mergeRegistries(loaded);
    this.byKey = new Map(this.items.map((i) => [i.key, i]));
    this.byPlugin = new Map(this.items.map((i) => [i.plugin, i]));
    this.index = buildSearchIndex(this.items.map((i) => i.plugin));
    this.icons.clear();
  }

  getItem(key: string): CatalogItem | undefined {
    return this.byKey.get(key) ?? this.items.find((i) => i.plugin.id === splitCatalogKey(key).id);
  }

  allItems(): readonly CatalogItem[] {
    return this.items;
  }

  status(): MarketplaceStatus {
    return {
      registries: this.loaded.map((l) => ({
        id: l.source.id,
        name: l.source.name,
        origin: l.origin,
        plugins: l.plugins.length,
        warnings: l.warnings.length,
        ...(l.error ? { error: l.error } : {}),
      })),
      offline: this.loaded.length > 0 && this.loaded.every((l) => l.origin === 'snapshot' || l.origin === 'stale-cache'),
    };
  }

  /* ---------------------------------------------------------------------------------------------- queries */

  private toEntry(item: CatalogItem, icon: string | undefined): CatalogEntry {
    const p = item.plugin;
    const deprecated = p.deprecated ? `Deprecated: ${p.deprecated.reason}${p.deprecated.replacedBy ? ` Use ${p.deprecated.replacedBy} instead.` : ''} ` : '';
    return {
      id: item.key,
      name: p.displayName,
      publisher: item.collision ? `${p.publisher.name} · ${item.registry.name}` : p.publisher.name,
      version: p.latest,
      description: `${deprecated}${p.description}`,
      categories: p.categories,
      verified: item.verified,
      updatedAt: p.versions.reduce((m, v) => Math.max(m, v.publishedAt), 0),
      ...(icon ? { iconUrl: icon } : {}),
    };
  }

  async search(q: CatalogQuery, signal: AbortSignal): Promise<CatalogPage> {
    await this.ensureLoaded();
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const parsed = parseMarketplaceQuery(q.text);
    if (q.category) parsed.filters.categories.push(q.category);
    const installedList = this.deps.installed();
    const installed = new Set(installedList.map((p) => p.id));
    const updates = new Set(this.updates.map((u) => u.id));
    const offset = q.cursor ? Math.max(0, Number.parseInt(q.cursor, 10) || 0) : 0;
    const result = searchPlugins(this.index, parsed, { sort: q.sort === 'updated' ? 'updated' : q.sort, offset, limit: q.pageSize, context: { installed, updates } });
    const entries = await Promise.all(
      result.hits.map(async (hit) => {
        const item = this.byPlugin.get(hit.plugin)!;
        return this.toEntry(item, await this.iconFor(item.plugin));
      }),
    );
    const next = offset + result.hits.length;
    return {
      entries,
      total: result.total,
      ...(next < result.total ? { nextCursor: String(next) } : {}),
      ...(q.cursor ? {} : { categories: result.categories }),
    };
  }

  /** `data:` icons are used as they are; small https SVGs are fetched as text and inlined (CSP: img-src has no https). */
  iconFor(plugin: RegistryPlugin): Promise<string | undefined> {
    const icon = plugin.icon;
    if (!icon) return Promise.resolve(undefined);
    if (icon.startsWith('data:')) return Promise.resolve(icon);
    const url = safeHttpsUrl(icon);
    if (!url || !/\.svg(\?|$)/i.test(url)) return Promise.resolve(undefined); // binary images cannot travel through the text-only http service
    let pending = this.icons.get(url);
    if (!pending) {
      pending = Promise.race([
        this.deps.http({ url, timeoutMs: ICON_TIMEOUT_MS }).then((r) => (r.status === 200 && r.body.length <= MAX_ICON_BYTES && /<svg[\s>]/i.test(r.body) ? svgToDataUri(r.body) : undefined)),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ICON_TIMEOUT_MS)),
      ]).catch(() => undefined);
      this.icons.set(url, pending);
    }
    return pending;
  }

  private fetchText(cache: Map<string, Promise<string | undefined>>, url: string | undefined): Promise<string | undefined> {
    const safe = safeHttpsUrl(url);
    if (!safe) return Promise.resolve(undefined);
    let pending = cache.get(safe);
    if (!pending) {
      pending = this.deps
        .http({ url: safe, timeoutMs: 10_000 })
        .then((r) => (r.status === 200 ? r.body.slice(0, README_MAX_CHARS) : undefined))
        .catch(() => undefined);
      cache.set(safe, pending);
    }
    return pending;
  }

  async details(key: string): Promise<CatalogDetails> {
    await this.ensureLoaded();
    const item = this.getItem(key);
    if (!item) throw new Error(`“${key}” is not in the registry`);
    const p = item.plugin;
    const latest = p.versions.find((v) => v.version === p.latest) ?? p.versions[0]!;
    const [readme, changelog, icon] = await Promise.all([this.fetchText(this.readmes, p.readmeUrl), this.fetchText(this.readmes, latest.changelogUrl), this.iconFor(p)]);
    return {
      ...this.toEntry(item, icon),
      versions: p.versions.map((v) => v.version),
      ...(p.repository ? { repository: p.repository } : {}),
      ...(readme ? { readme } : {}),
      ...(changelog ? { changelog } : {}),
    };
  }

  /* ---------------------------------------------------------------------------------------------- updates */

  async checkForUpdates(force: boolean): Promise<PluginUpdate[]> {
    await this.ensureLoaded(force);
    this.updates = computeUpdates(this.deps.installed(), this.items, this.deps.appVersion);
    return this.updates;
  }

  currentUpdates(): readonly PluginUpdate[] {
    return this.updates;
  }

  async installedUpdates(): Promise<UpdateInfo[]> {
    const list = await this.checkForUpdates(false);
    return list.map((u) => ({ id: u.id, installedVersion: u.installedVersion, latestVersion: u.latestVersion }));
  }

  /** The Plugin Manager's Updates tab passes the plain plugin id. */
  async install(id: string, version: string, progress: (p: Progress) => void, signal: AbortSignal): Promise<InstallResult> {
    await this.ensureLoaded();
    const item = this.getItem(id);
    if (!item) throw new Error(`“${id}” is not in the registry`);
    const outcome = await this.deps.install(item, version || undefined, (p) => progress({ fraction: p.fraction, message: p.message }), signal);
    this.updates = this.updates.filter((u) => u.id !== outcome.id);
    return { id: outcome.id, version: outcome.version };
  }

  /* ---------------------------------------------------------------------------------------------- recommendations */

  recommend(path: string, dismissed: ReadonlySet<string>): Recommendation[] {
    const installed = new Set(this.deps.installed().map((p) => p.id));
    return findRecommendations(this.items, path, { installed, dismissed });
  }

  asCatalogSource(): PluginCatalogSource {
    return {
      id: 'registry',
      title: 'Marketplace',
      search: (q, signal) => this.search(q, signal),
      details: (id) => this.details(id),
      installedUpdates: () => this.installedUpdates(),
      install: (id, version, progress, signal) => this.install(id, version, progress, signal),
    };
  }
}
