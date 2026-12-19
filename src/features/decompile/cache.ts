import { platform } from '@/app/services';
import { join, normalizeKey } from '@/platform/path';
import { readText, writeText, exists } from '@/platform/fsUtils';
import type { DirEntry } from '@/platform/types';
import { getSetting } from '@/features/settings/api';

/** Decompiled-source cache: `<data>/cache/decompiled/<dllhash>/<type>.cs`, size-capped LRU (last-used map persisted in `_lru.json`). */

const MB = 1024 * 1024;
let root: string | null = null;
let lru: Record<string, number> | null = null;
let puts = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

export async function cacheRoot(): Promise<string> {
  root ??= join((await platform().system.info()).appDataDir, 'cache', 'decompiled');
  return root;
}
/** Synchronous view for “is this path inside the cache?” checks; valid after the first `cacheRoot()` call. */
export const cacheRootSync = (): string | null => root;

export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export async function dllHash(dll: string): Promise<string> {
  const st = await platform().fs.stat(dll);
  return fnv1a(`${normalizeKey(dll)}|${st?.size ?? 0}|${Math.floor((st?.mtimeMs ?? 0) / 1000)}`);
}
export const safeName = (t: string): string => t.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/`/g, '_').replace(/\+/g, '.').slice(0, 150);

async function loadLru(): Promise<Record<string, number>> {
  if (lru) return lru;
  lru = {};
  try { lru = JSON.parse(await readText(platform().fs, join(await cacheRoot(), '_lru.json'))) as Record<string, number>; } catch { /* first run */ }
  return lru;
}
function scheduleSave(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void (async () => { try { await platform().fs.mkdir(await cacheRoot(), true); await writeText(platform().fs, join(await cacheRoot(), '_lru.json'), JSON.stringify(lru ?? {})); } catch { /* best effort */ } })(); }, 2000);
}

export async function cachePath(dll: string, typeName: string): Promise<string> {
  return join(await cacheRoot(), await dllHash(dll), `${safeName(typeName)}.cs`);
}

export async function readCached(dll: string, typeName: string): Promise<{ path: string; text: string } | null> {
  const path = await cachePath(dll, typeName);
  if (!(await exists(platform().fs, path).catch(() => false))) return null;
  const map = await loadLru();
  map[path] = Date.now(); scheduleSave();
  return { path, text: await readText(platform().fs, path) };
}

export async function putCached(dll: string, typeName: string, text: string): Promise<string> {
  const path = await cachePath(dll, typeName);
  await platform().fs.mkdir(join(path, '..'), true);
  await writeText(platform().fs, path, text);
  (await loadLru())[path] = Date.now(); scheduleSave();
  if (++puts % 15 === 0) void trimCache();
  return path;
}

/** Writes an arbitrary virtual document (server-provided text) into the cache folder and returns its path. */
export async function putVirtual(group: string, name: string, text: string): Promise<string> {
  const path = join(await cacheRoot(), `s-${fnv1a(group)}`, `${safeName(name)}.cs`);
  await platform().fs.mkdir(join(path, '..'), true);
  await writeText(platform().fs, path, text);
  (await loadLru())[path] = Date.now(); scheduleSave();
  return path;
}

interface Entry { path: string; size: number; used: number }
async function walk(dir: string, depth: number, out: Entry[], map: Record<string, number>): Promise<void> {
  let list: DirEntry[] = [];
  try { list = await platform().fs.readDir(dir); } catch { return; }
  for (const e of list) {
    if (e.kind === 'dir' && depth < 2) await walk(e.path, depth + 1, out, map);
    else if (e.kind === 'file' && e.name !== '_lru.json') out.push({ path: e.path, size: e.size, used: map[e.path] ?? e.mtimeMs });
  }
}

export async function cacheSize(): Promise<number> {
  const out: Entry[] = [];
  await walk(await cacheRoot(), 0, out, await loadLru());
  return out.reduce((a, b) => a + b.size, 0);
}

/** Deletes least-recently-used files until the cache is below the configured limit. Returns deleted bytes. */
export async function trimCache(limitBytes = getSetting<number>('decompile.cacheMaxMb') * MB): Promise<number> {
  const out: Entry[] = [];
  const map = await loadLru();
  await walk(await cacheRoot(), 0, out, map);
  let total = out.reduce((a, b) => a + b.size, 0);
  let freed = 0;
  for (const e of out.sort((a, b) => a.used - b.used)) {
    if (total <= limitBytes) break;
    try { await platform().fs.remove(e.path); total -= e.size; freed += e.size; delete map[e.path]; } catch { /* in use */ }
  }
  if (freed) scheduleSave();
  return freed;
}

export async function clearCache(): Promise<void> {
  try { await platform().fs.remove(await cacheRoot(), { recursive: true }); } catch { /* absent */ }
  lru = {};
}
