import { platform } from '@/app/services';
import { readText } from '@/platform/fsUtils';
import { dirname, join } from '@/platform/path';
import { useProjects } from '../project/projectStore';
import { getSetting } from '../dotnet/toolSettings';
import { parseNugetConfig } from './outdated';

/** NuGet v3 client over `HttpService` (service index → SearchQueryService / PackageBaseAddress), cached with a TTL. */
export interface PackageHit {
  id: string;
  version: string;
  description: string;
  authors: string;
  totalDownloads: number;
  verified?: boolean;
  versions: string[];
}
export interface SearchResult { hits: PackageHit[]; demo: boolean; error?: string }
export interface SearchOptions { prerelease: boolean; source?: string; take?: number; skip?: number }

export const DEFAULT_SOURCE = 'https://api.nuget.org/v3/index.json';

const cache = new Map<string, { t: number; v: unknown }>();
let networkDownUntil = 0;

/** Drops cached v3 responses (Free Memory). */
export function clearNuGetCache(): number { const n = cache.size; cache.clear(); return n * 30_000; }

const ttl = (): number => getSetting<number>('nuget.cacheTtlSeconds') * 1000;
function cached<T>(key: string): T | undefined {
  const hit = cache.get(key);
  return hit && Date.now() - hit.t < ttl() ? (hit.v as T) : undefined;
}
const remember = <T,>(key: string, v: T): T => (cache.set(key, { t: Date.now(), v }), v);

async function getJson<T>(url: string): Promise<T> {
  const hit = cached<T>(url);
  if (hit) return hit;
  const r = await platform().http.request({ url, headers: { Accept: 'application/json' }, timeoutMs: 5000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status} from ${url}`);
  return remember(url, JSON.parse(r.body) as T);
}

interface ServiceIndex { resources: { '@id': string; '@type': string | string[] }[] }
async function resource(source: string, type: string): Promise<string> {
  const idx = await getJson<ServiceIndex>(source);
  const r = idx.resources.find((x) => (Array.isArray(x['@type']) ? x['@type'] : [x['@type']]).some((t) => t.startsWith(type)));
  if (!r) throw new Error(`${type} not offered by ${source}`);
  return r['@id'];
}

interface RawHit { id: string; version: string; description?: string; authors?: string[] | string; totalDownloads?: number; verified?: boolean; versions?: { version: string }[] }

/** Package sources: `nuget.sources` setting + every nuget.config from the workspace root upwards (enabled, remote v3 only). */
export async function listSources(): Promise<string[]> {
  const out: string[] = [];
  const add = (u: string): void => { if (/^https?:\/\/.+/i.test(u) && !out.includes(u)) out.push(u); };
  const fs = platform().fs;
  let d = useProjects.getState().descriptor?.rootDir;
  for (let i = 0; d && i < 32; i++) {
    for (const name of ['nuget.config', 'NuGet.Config', 'NuGet.config']) {
      const p = join(d, name);
      if (await fs.stat(p)) {
        const cfg = parseNugetConfig(await readText(fs, p).catch(() => ''));
        cfg.sources.filter((s) => s.enabled).forEach((s) => add(s.url));
        break;
      }
    }
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  getSetting<string>('nuget.sources').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach(add);
  if (!out.length) out.push(DEFAULT_SOURCE);
  return out;
}

export const NuGetApi = {
  isDemoForced: (): boolean => getSetting<string>('nuget.offlineDemo') === 'always',

  async search(query: string, o: SearchOptions): Promise<SearchResult> {
    const mode = getSetting<string>('nuget.offlineDemo');
    const { mockSearch } = await import('./nugetMock');
    if (mode === 'always' || (mode === 'auto' && Date.now() < networkDownUntil)) return { hits: mockSearch(query, o.prerelease), demo: true };
    try {
      const source = o.source ?? (await listSources())[0] ?? DEFAULT_SOURCE;
      const base = await resource(source, 'SearchQueryService');
      const url = `${base}?q=${encodeURIComponent(query)}&skip=${o.skip ?? 0}&take=${o.take ?? 30}&prerelease=${o.prerelease}&semVerLevel=2.0.0`;
      const j = await getJson<{ data: RawHit[] }>(url);
      return {
        demo: false,
        hits: j.data.map((h) => ({ id: h.id, version: h.version, description: h.description ?? '', authors: Array.isArray(h.authors) ? h.authors.join(', ') : (h.authors ?? ''), totalDownloads: h.totalDownloads ?? 0, verified: h.verified, versions: (h.versions ?? []).map((v) => v.version).reverse() })),
      };
    } catch (err) {
      if (mode === 'never') return { hits: [], demo: false, error: err instanceof Error ? err.message : String(err) };
      networkDownUntil = Date.now() + 60_000;
      return { hits: mockSearch(query, o.prerelease), demo: true, error: err instanceof Error ? err.message : String(err) };
    }
  },

  /** All versions (newest first). Falls back to the hit's own list / demo data. */
  async versions(id: string, fallback: string[] = [], source?: string): Promise<string[]> {
    if (NuGetApi.isDemoForced() || Date.now() < networkDownUntil) return fallback;
    try {
      const src = source ?? (await listSources())[0] ?? DEFAULT_SOURCE;
      const base = await resource(src, 'PackageBaseAddress');
      const j = await getJson<{ versions: string[] }>(`${base}${id.toLowerCase()}/index.json`);
      return [...j.versions].reverse();
    } catch {
      return fallback;
    }
  },

  clearCache(): void {
    cache.clear();
    networkDownUntil = 0;
  },
};
