import { platformReady } from '@/app/services';
import { isUnder, join, normalizeKey } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { canCompress, gunzip, gzip } from './compress';
import { cyrb53 } from './hash';
import type { FileManifest, IndexEntry, Revision, WorkspaceIndex } from './types';

/** Disk layer of Local History: `<appData>/history/<workspaceHash>/<pathHash>/{manifest.json,<id>.bin}` + `<workspaceHash>/index.json`. */
const enc = new TextEncoder();
const dec = new TextDecoder();
const madeDirs = new Set<string>();
const indexes = new Map<string, WorkspaceIndex>();
const dirtyIndexes = new Set<string>();
let indexTimer: ReturnType<typeof setTimeout> | null = null;
let rootCache: string | null = null;

export async function historyRoot(): Promise<string> {
  if (rootCache) return rootCache;
  const info = await (await platformReady).system.info();
  rootCache = join(info.appDataDir, 'history');
  return rootCache;
}

export const wsHashFor = (path: string): string => {
  const root = useWorkspace.getState().root;
  return cyrb53(root && isUnder(root, path, true) ? normalizeKey(root) : '_external');
};
export const currentWsHash = (): string => cyrb53(useWorkspace.getState().root ? normalizeKey(useWorkspace.getState().root as string) : '_external');
export const pathHash = (path: string): string => cyrb53(normalizeKey(path));

export async function fileDir(path: string): Promise<string> {
  return join(await historyRoot(), wsHashFor(path), pathHash(path));
}

async function ensureDir(dir: string): Promise<void> {
  if (madeDirs.has(dir)) return;
  await (await platformReady).fs.mkdir(dir, true);
  madeDirs.add(dir);
}

async function readJson<T>(path: string): Promise<T | null> {
  const fs = (await platformReady).fs;
  try {
    if (!(await fs.stat(path))) return null;
    return JSON.parse(dec.decode(await fs.readBytes(path))) as T;
  } catch {
    return null;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await (await platformReady).fs.writeBytes(path, enc.encode(JSON.stringify(value)), { atomic: true });
}

export const readManifest = async (path: string): Promise<FileManifest | null> => readJson<FileManifest>(join(await fileDir(path), 'manifest.json'));

export async function writeManifest(m: FileManifest): Promise<void> {
  const dir = await fileDir(m.path);
  await ensureDir(dir);
  await writeJson(join(dir, 'manifest.json'), m);
}

export async function writeBlob(path: string, id: string, raw: Uint8Array): Promise<{ file: string; stored: number; gz: boolean }> {
  const dir = await fileDir(path);
  await ensureDir(dir);
  let data = raw;
  let gz = false;
  if (canCompress()) {
    try {
      data = await gzip(raw);
      gz = true;
    } catch {
      data = raw;
    }
  }
  const file = `${id}.bin`;
  await (await platformReady).fs.writeBytes(join(dir, file), data, { atomic: true });
  return { file, stored: data.length, gz };
}

export async function readRevisionBytes(path: string, rev: Revision): Promise<Uint8Array> {
  if (!rev.file) return new Uint8Array();
  const data = await (await platformReady).fs.readBytes(join(await fileDir(path), rev.file));
  return rev.gz ? gunzip(data) : data;
}

export async function removeBlob(path: string, file: string): Promise<void> {
  if (!file) return;
  await (await platformReady).fs.remove(join(await fileDir(path), file)).catch(() => undefined);
}

export async function removeFileHistory(path: string): Promise<void> {
  await (await platformReady).fs.remove(await fileDir(path), { recursive: true }).catch(() => undefined);
  madeDirs.delete(await fileDir(path));
}

// ---------- workspace index ----------
export async function loadIndex(ws: string): Promise<WorkspaceIndex> {
  let idx = indexes.get(ws);
  if (idx) return idx;
  idx = (await readJson<WorkspaceIndex>(join(await historyRoot(), ws, 'index.json'))) ?? { v: 1, files: {} };
  indexes.set(ws, idx);
  return idx;
}

export async function updateIndex(path: string, entry: IndexEntry | null): Promise<void> {
  const ws = wsHashFor(path);
  const idx = await loadIndex(ws);
  if (entry) idx.files[pathHash(path)] = entry;
  else delete idx.files[pathHash(path)];
  dirtyIndexes.add(ws);
  if (!indexTimer) indexTimer = setTimeout(() => void flushIndexes(), 4000);
}

export async function flushIndexes(): Promise<void> {
  if (indexTimer) clearTimeout(indexTimer);
  indexTimer = null;
  for (const ws of Array.from(dirtyIndexes)) {
    dirtyIndexes.delete(ws);
    const idx = indexes.get(ws);
    if (!idx) continue;
    const dir = join(await historyRoot(), ws);
    await ensureDir(dir);
    await writeJson(join(dir, 'index.json'), idx);
  }
}

/** Every workspace folder that has an index (for global usage / pruning). */
export async function listWorkspaces(): Promise<string[]> {
  const fs = (await platformReady).fs;
  const root = await historyRoot();
  if (!(await fs.stat(root))) return [];
  return (await fs.readDir(root)).filter((e) => e.kind === 'dir').map((e) => e.name);
}

export async function clearAllHistory(): Promise<void> {
  const fs = (await platformReady).fs;
  const root = await historyRoot();
  await fs.remove(root, { recursive: true }).catch(() => undefined);
  indexes.clear();
  dirtyIndexes.clear();
  madeDirs.clear();
}

export function entryFromManifest(m: FileManifest): IndexEntry | null {
  const last = m.revs[m.revs.length - 1];
  if (!last) return null;
  const blobs = new Map<string, number>();
  for (const r of m.revs) if (r.file) blobs.set(r.file, r.stored);
  let bytes = 0;
  blobs.forEach((v) => (bytes += v));
  return { path: m.path, ts: last.ts, event: last.event, label: last.label, deleted: last.deleted, n: m.revs.length, bytes, oldest: m.revs[0].ts };
}

export function markIndexDirty(ws: string): void {
  dirtyIndexes.add(ws);
  if (!indexTimer) indexTimer = setTimeout(() => void flushIndexes(), 4000);
}

/** Explicit (workspace, path-hash) addressing — used by pruning, which also visits other workspaces. */
export async function readManifestAt(ws: string, ph: string): Promise<FileManifest | null> {
  return readJson<FileManifest>(join(await historyRoot(), ws, ph, 'manifest.json'));
}
export async function writeManifestAt(ws: string, ph: string, m: FileManifest): Promise<void> {
  const dir = join(await historyRoot(), ws, ph);
  await ensureDir(dir);
  await writeJson(join(dir, 'manifest.json'), m);
}
export async function removeBlobAt(ws: string, ph: string, file: string): Promise<void> {
  if (file) await (await platformReady).fs.remove(join(await historyRoot(), ws, ph, file)).catch(() => undefined);
}
export async function removeDirAt(ws: string, ph: string): Promise<void> {
  const dir = join(await historyRoot(), ws, ph);
  await (await platformReady).fs.remove(dir, { recursive: true }).catch(() => undefined);
  madeDirs.delete(dir);
}
