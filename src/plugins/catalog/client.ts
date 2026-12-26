/**
 * Registry client: loads registry indexes from the network, a local folder, the on-disk cache or the bundled snapshot,
 * and merges several registries without ever silently overriding an id.
 *
 * All side effects go through `RegistryIo`, so every failure mode (offline, 404, HTML, huge body, clock skew…) is
 * unit-tested without a network. The production binding is `src/features/plugins/marketplace/io.ts`.
 *
 * Network etiquette: ETag / If-None-Match, 6 h TTL, stale-while-revalidate (the UI is never blocked by a refresh when a
 * cache exists), exponential back-off after failures, no telemetry, no cookies, nothing is requested at startup.
 */
import { join } from '@/platform/path';
import { MAX_SHARDS, parseRegistryIndex, RegistryError, safeHttpsUrl, type RegistryIndex, type RegistryPlugin } from './registry';

export const DEFAULT_REGISTRY_URL = 'https://raw.githubusercontent.com/adam1442/Kekenik-Code/main/registry/index.json';
export const DEFAULT_REGISTRY_ID = 'official';
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const MAX_INDEX_CHARS = 8 * 1024 * 1024;
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;
const BACKOFF_BASE_MS = 30_000;
const BACKOFF_MAX_MS = 60 * 60 * 1000;

export interface RegistrySource {
  id: string;
  name: string;
  /** `https://…/index.json` or a local folder containing `index.json`. */
  url: string;
  enabled: boolean;
  /** Only the built-in default registry is trusted to label publishers as “verified”. */
  trusted?: boolean;
}

export type RegistryOrigin = 'network' | 'cache' | 'stale-cache' | 'snapshot' | 'local';

export interface LoadedRegistry {
  source: RegistrySource;
  origin: RegistryOrigin;
  plugins: RegistryPlugin[];
  warnings: string[];
  generatedAt: number;
  /** When the data was last confirmed fresh (epoch ms). */
  fetchedAt: number;
  /** Why the network was not used (shown as a hint in the UI). */
  error?: string;
}

export interface HttpReply {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface RegistryIo {
  http(o: { url: string; headers?: Record<string, string>; timeoutMs?: number }): Promise<HttpReply>;
  /** `null` when the file does not exist. */
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  cacheDir: string;
  now(): number;
  /** Tests only: accept non-https registry URLs (loopback servers). */
  allowInsecure?: boolean;
  /** The index bundled with the app (offline fallback). */
  snapshot?(): Promise<string>;
}

interface CacheRecord {
  url: string;
  etag?: string;
  fetchedAt: number;
  body: string;
}

/** Small stable hash for cache file names (not security relevant). */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const isLocalRegistryUrl = (url: string): boolean => !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) || /^[a-zA-Z]:[\\/]/.test(url);

export function localIndexPath(url: string): string {
  const normalised = url.replace(/\\/g, '/').replace(/^file:\/\/\/?/i, '');
  return /\.json$/i.test(normalised) ? normalised : join(normalised, 'index.json');
}

export class RegistryClient {
  private readonly failures = new Map<string, { count: number; nextTryAt: number }>();

  constructor(private readonly io: RegistryIo) {}

  /** Loads one registry; never throws — problems end up in `error`/`warnings` and an empty or fallback plugin list. */
  async load(source: RegistrySource, opts: { force?: boolean; offline?: boolean } = {}): Promise<LoadedRegistry> {
    const base = { source, plugins: [] as RegistryPlugin[], warnings: [] as string[], generatedAt: 0, fetchedAt: this.io.now() };
    try {
      if (isLocalRegistryUrl(source.url)) return await this.loadLocal(source, base);
      return await this.loadRemote(source, opts.force === true, opts.offline === true);
    } catch (e) {
      return { ...base, origin: 'local', error: e instanceof Error ? e.message : String(e) };
    }
  }

  async loadAll(sources: readonly RegistrySource[], opts: { force?: boolean; offline?: boolean } = {}): Promise<LoadedRegistry[]> {
    return Promise.all(sources.filter((s) => s.enabled).map((s) => this.load(s, opts)));
  }

  private async loadLocal(source: RegistrySource, base: Omit<LoadedRegistry, 'origin'>): Promise<LoadedRegistry> {
    const text = await this.io.readText(localIndexPath(source.url));
    if (text === null) throw new RegistryError(`No index.json found in ${source.url}`);
    const index = parseRegistryIndex(text, { allowRelativeUrls: true });
    return { ...base, origin: 'local', plugins: index.plugins, warnings: index.warnings, generatedAt: index.generatedAt };
  }

  private cachePath(url: string): string {
    return join(this.io.cacheDir, `registry-${fnv1a(url)}.json`);
  }

  private async readCache(url: string): Promise<CacheRecord | null> {
    try {
      const text = await this.io.readText(this.cachePath(url));
      if (!text) return null;
      const raw: unknown = JSON.parse(text);
      if (typeof raw !== 'object' || raw === null) return null;
      const r = raw as Record<string, unknown>;
      if (r.url !== url || typeof r.body !== 'string' || typeof r.fetchedAt !== 'number') return null;
      return { url, body: r.body, fetchedAt: r.fetchedAt, ...(typeof r.etag === 'string' ? { etag: r.etag } : {}) };
    } catch {
      return null;
    }
  }

  private async writeCache(rec: CacheRecord): Promise<void> {
    try {
      await this.io.writeText(this.cachePath(rec.url), JSON.stringify(rec));
    } catch {
      // A read-only or full disk must not break browsing: the cache is an optimisation.
    }
  }

  private inBackoff(id: string): boolean {
    const f = this.failures.get(id);
    return !!f && this.io.now() < f.nextTryAt;
  }

  private recordFailure(id: string): void {
    const count = (this.failures.get(id)?.count ?? 0) + 1;
    this.failures.set(id, { count, nextTryAt: this.io.now() + Math.min(BACKOFF_BASE_MS * 2 ** (count - 1), BACKOFF_MAX_MS) });
  }

  /** Fetches (or revalidates) ONE document. Returns the body text and how it was obtained. */
  private async fetchDocument(key: string, url: string, force: boolean, offline = false): Promise<{ body: string; origin: RegistryOrigin; fetchedAt: number; error?: string }> {
    if (!this.io.allowInsecure && !safeHttpsUrl(url)) throw new RegistryError(`Registry URLs must use https: ${url}`);
    const cached = await this.readCache(url);
    const now = this.io.now();
    const age = cached ? now - cached.fetchedAt : Infinity;
    // A cache from the future means the clock moved backwards: treat it as stale instead of trusting it forever.
    const fresh = cached !== null && age >= -CLOCK_SKEW_TOLERANCE_MS && age < CACHE_TTL_MS;
    if (cached && fresh && !force) return { body: cached.body, origin: 'cache', fetchedAt: cached.fetchedAt };
    // Offline mode (recommendations, startup): never touch the network; any cache is better than nothing.
    if (offline) {
      if (cached) return { body: cached.body, origin: 'stale-cache', fetchedAt: cached.fetchedAt };
      throw new RegistryError('Not downloaded yet');
    }
    if (cached && !force && this.inBackoff(key)) return { body: cached.body, origin: 'stale-cache', fetchedAt: cached.fetchedAt, error: 'Offline — showing the last downloaded list' };
    if (!cached && this.inBackoff(key) && !force) throw new RegistryError('The registry could not be reached recently; retrying later');
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cached?.etag) headers['If-None-Match'] = cached.etag;
      const reply = await this.io.http({ url, headers, timeoutMs: 15_000 });
      if (reply.status === 304 && cached) {
        this.failures.delete(key);
        await this.writeCache({ ...cached, fetchedAt: now });
        return { body: cached.body, origin: 'network', fetchedAt: now };
      }
      if (reply.status < 200 || reply.status >= 300) throw new RegistryError(`The registry answered HTTP ${reply.status}`);
      if (reply.body.length > MAX_INDEX_CHARS) throw new RegistryError('The registry index is larger than 8 MB');
      parseRegistryIndex(reply.body); // validate BEFORE caching: a captive-portal page must not replace a good cache
      this.failures.delete(key);
      const etag = Object.entries(reply.headers).find(([k]) => k.toLowerCase() === 'etag')?.[1];
      await this.writeCache({ url, body: reply.body, fetchedAt: now, ...(etag ? { etag } : {}) });
      return { body: reply.body, origin: 'network', fetchedAt: now };
    } catch (e) {
      this.recordFailure(key);
      const message = e instanceof Error ? e.message : String(e);
      if (cached) return { body: cached.body, origin: 'stale-cache', fetchedAt: cached.fetchedAt, error: message };
      throw e;
    }
  }

  private async loadRemote(source: RegistrySource, force: boolean, offline: boolean): Promise<LoadedRegistry> {
    let doc: { body: string; origin: RegistryOrigin; fetchedAt: number; error?: string };
    try {
      doc = await this.fetchDocument(source.id, source.url, force, offline);
    } catch (e) {
      const snapshot = source.trusted && this.io.snapshot ? await this.io.snapshot().catch(() => null) : null;
      if (snapshot === null) throw e;
      const index = parseRegistryIndex(snapshot);
      return {
        source,
        origin: 'snapshot',
        plugins: index.plugins,
        warnings: index.warnings,
        generatedAt: index.generatedAt,
        fetchedAt: 0,
        error: `${e instanceof Error ? e.message : String(e)} — showing the list bundled with this app`,
      };
    }
    const index = parseRegistryIndex(doc.body);
    const merged = await this.loadShards(source, index, force, offline);
    return {
      source,
      origin: doc.origin,
      plugins: merged.plugins,
      warnings: merged.warnings,
      generatedAt: index.generatedAt,
      fetchedAt: doc.fetchedAt,
      ...(doc.error ? { error: doc.error } : {}),
    };
  }

  private async loadShards(source: RegistrySource, index: RegistryIndex, force: boolean, offline: boolean): Promise<{ plugins: RegistryPlugin[]; warnings: string[] }> {
    const plugins = [...index.plugins];
    const warnings = [...index.warnings];
    const ids = new Set(plugins.map((p) => p.id));
    for (const shard of index.shards.slice(0, MAX_SHARDS)) {
      let shardUrl: string;
      try {
        shardUrl = new URL(shard, source.url).toString();
      } catch {
        warnings.push(`shard ${shard}: invalid URL`);
        continue;
      }
      try {
        const doc = await this.fetchDocument(`${source.id}#${shardUrl}`, shardUrl, force, offline);
        const part = parseRegistryIndex(doc.body);
        warnings.push(...part.warnings);
        for (const p of part.plugins) {
          if (ids.has(p.id)) warnings.push(`${p.id}: also listed in an earlier shard; skipped`);
          else {
            ids.add(p.id);
            plugins.push(p);
          }
        }
      } catch (e) {
        warnings.push(`shard ${shardUrl}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return { plugins, warnings };
  }
}

/* ------------------------------------------------------------------------------------------ sources from settings */

/** Builds the registry list from the two settings; the default registry is always first unless the user overrides it. */
export function resolveRegistrySources(
  registriesSetting: unknown,
  extraUrls: unknown,
  defaults: { url: string } = { url: DEFAULT_REGISTRY_URL },
): RegistrySource[] {
  const sources: RegistrySource[] = [{ id: DEFAULT_REGISTRY_ID, name: 'Kekenik Registry', url: defaults.url, enabled: true, trusted: true }];
  const usedIds = new Set([DEFAULT_REGISTRY_ID]);
  const urls = new Set([defaults.url]);
  if (Array.isArray(registriesSetting)) {
    for (const item of registriesSetting.slice(0, 32)) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== 'string' || typeof r.url !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(r.id) || !r.url.trim()) continue;
      const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 48) : r.id;
      const enabled = r.enabled !== false;
      if (r.id === DEFAULT_REGISTRY_ID) {
        // The user may repoint or disable the default registry; it stays the only trusted one.
        sources[0] = { ...sources[0]!, url: r.url.trim(), name, enabled };
        urls.add(r.url.trim());
        continue;
      }
      if (usedIds.has(r.id) || urls.has(r.url.trim())) continue;
      usedIds.add(r.id);
      urls.add(r.url.trim());
      sources.push({ id: r.id, name, url: r.url.trim(), enabled });
    }
  }
  if (Array.isArray(extraUrls)) {
    for (const u of extraUrls.slice(0, 32)) {
      if (typeof u !== 'string' || !u.trim() || urls.has(u.trim())) continue;
      const url = u.trim();
      const id = `custom-${fnv1a(url)}`;
      urls.add(url);
      usedIds.add(id);
      sources.push({ id, name: isLocalRegistryUrl(url) ? `Local: ${url}` : url.replace(/^https:\/\//, '').slice(0, 48), url, enabled: true });
    }
  }
  return sources;
}

/* ------------------------------------------------------------------------------------------ merging */

export interface CatalogItem {
  /** Unique key: the plugin id, or `<id>@<registryId>` for the second and later registry carrying the same id. */
  key: string;
  plugin: RegistryPlugin;
  registry: RegistrySource;
  origin: RegistryOrigin;
  /** The same id is offered by more than one registry (the UI shows publisher + registry badges). */
  collision: boolean;
  /** `verified` counts only when the registry itself is trusted. */
  verified: boolean;
}

export function mergeRegistries(loaded: readonly LoadedRegistry[]): CatalogItem[] {
  const counts = new Map<string, number>();
  for (const l of loaded) for (const p of l.plugins) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  const seen = new Set<string>();
  const items: CatalogItem[] = [];
  for (const l of loaded) {
    for (const plugin of l.plugins) {
      const first = !seen.has(plugin.id);
      seen.add(plugin.id);
      items.push({
        key: first ? plugin.id : `${plugin.id}@${l.source.id}`,
        plugin,
        registry: l.source,
        origin: l.origin,
        collision: (counts.get(plugin.id) ?? 0) > 1,
        verified: l.source.trusted === true && plugin.publisher.verified,
      });
    }
  }
  return items;
}

export function splitCatalogKey(key: string): { id: string; registryId?: string } {
  const at = key.indexOf('@');
  return at < 0 ? { id: key } : { id: key.slice(0, at), registryId: key.slice(at + 1) };
}
