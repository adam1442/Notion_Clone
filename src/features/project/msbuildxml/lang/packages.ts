/** NuGet lookups for IntelliSense: debounced, cancellable, cached in a bounded map; offline degrades to "no data". */
import { NuGetApi, type PackageHit } from '../../../nuget/nugetApi';

const TTL_MS = 5 * 60_000;
const MAX = 60;

interface Entry<T> { t: number; v: T }
const searches = new Map<string, Entry<{ hits: PackageHit[]; offline: boolean }>>();
const versionsCache = new Map<string, Entry<string[]>>();
const infoCache = new Map<string, Entry<PackageInfo | null>>();

export interface PackageInfo { id: string; latest: string; description: string; authors: string }
export interface Cancel { isCancellationRequested: boolean }

function put<T>(m: Map<string, Entry<T>>, k: string, v: T): T {
  if (m.size >= MAX) m.delete(m.keys().next().value as string);
  m.set(k, { t: Date.now(), v });
  return v;
}
const fresh = <T,>(m: Map<string, Entry<T>>, k: string): T | undefined => {
  const e = m.get(k);
  return e && Date.now() - e.t < TTL_MS ? e.v : undefined;
};

export const clearPackageCaches = (): void => { searches.clear(); versionsCache.clear(); infoCache.clear(); };
export const isStable = (v: string): boolean => !v.includes('-');

/** Debounced (300 ms) search; resolves null when cancelled meanwhile. */
export async function searchPackageIds(query: string, prerelease: boolean, token: Cancel, debounceMs = 300): Promise<{ hits: PackageHit[]; offline: boolean } | null> {
  const q = query.trim();
  if (q.length < 2) return { hits: [], offline: false };
  const key = `${q.toLowerCase()}|${prerelease}`;
  const hit = fresh(searches, key);
  if (hit) return hit;
  await new Promise<void>((r) => setTimeout(r, debounceMs));
  if (token.isCancellationRequested) return null;
  const res = await NuGetApi.search(q, { prerelease, take: 25 });
  if (token.isCancellationRequested) return null;
  const offline = (res.demo && !NuGetApi.isDemoForced()) || !!res.error;
  return put(searches, key, { hits: offline && !NuGetApi.isDemoForced() ? [] : res.hits, offline });
}

/** Versions of a package, newest first. Empty when unknown/offline. */
export async function packageVersions(id: string, token: Cancel, prerelease: boolean): Promise<string[]> {
  const key = id.toLowerCase();
  let list = fresh(versionsCache, key);
  if (!list) {
    list = await NuGetApi.versions(id, []);
    if (token.isCancellationRequested) return [];
    if (list.length) put(versionsCache, key, list);
  }
  return prerelease ? list : list.filter(isStable);
}

export async function packageInfo(id: string): Promise<PackageInfo | null> {
  const key = id.toLowerCase();
  const c = infoCache.get(key);
  if (c && Date.now() - c.t < TTL_MS) return c.v;
  const res = await NuGetApi.search(id, { prerelease: false, take: 5 });
  if (res.demo && !NuGetApi.isDemoForced()) return null;
  const h = res.hits.find((x) => x.id.toLowerCase() === key);
  return put(infoCache, key, h ? { id: h.id, latest: h.version, description: h.description, authors: h.authors } : null);
}

/** Latest stable version (or newest when only prereleases exist). */
export async function latestVersion(id: string): Promise<string | null> {
  const list = await packageVersions(id, { isCancellationRequested: false }, true);
  return list.find(isStable) ?? list[0] ?? (await packageInfo(id))?.latest ?? null;
}
