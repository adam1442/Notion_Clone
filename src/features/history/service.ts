import { platformReady } from '@/app/services';
import { scheduleIdle } from '@/core/async';
import { Emitter } from '@/core/events';
import { uid } from '@/core/ids';
import { createLogger } from '@/core/log';
import { decodeBytes, encodeText, sniffBom, type EncodingId } from '@/features/editor/io/encoding';
import { getDoc, getDocState, reloadDoc } from '@/features/editor/service/documents';
import { dirname, isUnder, normalizeKey, relative } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { cyrb53, contentHash } from './hash';
import { applyRetention, pruneAll } from './prune';
import { historyConfig, type HistoryConfig } from './settings';
import { clearAllHistory, entryFromManifest, flushIndexes, listWorkspaces, loadIndex, pathHash, readManifest, readRevisionBytes, removeBlob, updateIndex, wsHashFor, writeBlob, writeManifest } from './storage';
import type { FileManifest, HistoryEvent, IndexEntry, Revision, SnapshotMeta } from './types';

const log = createLogger('history');

export const historyEvents = { changed: new Emitter<string>() };

// ---------- serialised, idle-scheduled work queue (never on the typing path) ----------
let tail: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>, urgent: boolean): Promise<T> {
  const run = (): Promise<T> => {
    const p = tail.then(job, job);
    tail = p.catch(() => undefined);
    return p;
  };
  if (urgent) return run();
  return new Promise<T>((resolve, reject) => scheduleIdle(() => void run().then(resolve, reject), 800));
}

// ---------- own-write bookkeeping (the watcher must not re-snapshot what we just wrote) ----------
const ownWrites = new Map<string, number>();
export function markOwnWrite(path: string): void {
  ownWrites.set(normalizeKey(path), Date.now());
  if (ownWrites.size > 200) ownWrites.delete(ownWrites.keys().next().value as string);
}
export const isOwnWrite = (path: string, windowMs = 2500): boolean => Date.now() - (ownWrites.get(normalizeKey(path)) ?? 0) < windowMs;

// ---------- eligibility ----------
export function isIgnoredPath(path: string, cfg: Pick<HistoryConfig, 'ignore'> = historyConfig()): boolean {
  const ws = useWorkspace.getState().root;
  const rel = ws && isUnder(ws, path, true) ? relative(ws, path) : path;
  const parts = rel.split('/').filter(Boolean);
  const file = (parts[parts.length - 1] ?? '').toLowerCase();
  const dirs = parts.slice(0, -1).map((p) => p.toLowerCase());
  for (const raw of cfg.ignore) {
    const p = raw.trim().toLowerCase();
    if (!p) continue;
    if (p.includes('*')) {
      const re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
      if (re.test(file)) return true;
    } else if (file === p || dirs.includes(p)) return true;
  }
  return false;
}

export function looksBinary(bytes: Uint8Array): boolean {
  if (sniffBom(bytes)) return false;
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

function eolOf(text: string): Revision['eol'] {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf === 0 && lf === 0 ? 'none' : crlf > 0 && lf > 0 ? 'mixed' : crlf > 0 ? 'CRLF' : 'LF';
}

export function isEligible(path: string, size: number, cfg: HistoryConfig = historyConfig()): boolean {
  if (!cfg.enabled || size > cfg.maxFileBytes || isIgnoredPath(path, cfg)) return false;
  if (!cfg.includeOutside && wsHashFor(path) === cyrb53('_external')) return false;
  return true;
}

// ---------- write path ----------
let bytesSincePrune = 0;
let pruneTimer: ReturnType<typeof setTimeout> | null = null;
export function schedulePrune(delayMs = 60_000): void {
  if (pruneTimer) return;
  pruneTimer = setTimeout(() => {
    pruneTimer = null;
    scheduleIdle(() => void enqueue(() => pruneAll(), true).catch((e) => log.warn('prune failed', e)), 2000);
  }, delayMs);
}

async function persist(m: FileManifest): Promise<void> {
  await writeManifest(m);
  await updateIndex(m.path, entryFromManifest(m));
  historyEvents.changed.fire(m.path);
}

async function write(path: string, bytes: Uint8Array, meta: SnapshotMeta, cfg: HistoryConfig): Promise<Revision> {
  const m: FileManifest = (await readManifest(path)) ?? { v: 1, path, revs: [] };
  m.path = path;
  const hash = await contentHash(bytes);
  const last = m.revs[m.revs.length - 1];
  if (last && !last.deleted && last.hash === hash) {
    if (meta.label && last.label !== meta.label) {
      last.label = meta.label;
      await persist(m);
    }
    return last;
  }
  const decoded = decodeBytes(bytes);
  const id = `${Date.now().toString(36)}-${uid('r')}`;
  const reuse = m.revs.find((r) => !r.deleted && r.hash === hash);
  const blob = reuse ? { file: reuse.file, stored: reuse.stored, gz: reuse.gz } : await writeBlob(path, id, bytes);
  const rev: Revision = { id, ts: Date.now(), event: meta.event, label: meta.label, size: bytes.length, stored: blob.stored, hash, encoding: decoded.encoding, bom: decoded.bom, eol: eolOf(decoded.text), gz: blob.gz, file: blob.file };
  m.revs.push(rev);
  for (const f of applyRetention(m, cfg)) await removeBlob(path, f);
  await persist(m);
  bytesSincePrune += blob.stored;
  if (bytesSincePrune > 25 * 1024 * 1024) { bytesSincePrune = 0; schedulePrune(5000); } else schedulePrune();
  return rev;
}

/** Stores `bytes` as a new revision unless identical to the newest one (then that revision is returned). Null = not eligible. */
export async function snapshotBytes(path: string, bytes: Uint8Array, meta: SnapshotMeta): Promise<Revision | null> {
  const cfg = historyConfig();
  if (!isEligible(path, bytes.length, cfg) || looksBinary(bytes)) return null;
  return enqueue(() => write(path, bytes, meta, cfg), !!meta.urgent).catch((e) => {
    log.warn(`snapshot failed for ${path}`, e);
    return null;
  });
}

/** What the user currently sees: the dirty buffer when the file is open and modified, otherwise the disk content. */
export async function currentBytes(path: string): Promise<Uint8Array | null> {
  const doc = getDoc(path);
  const st = getDocState(path);
  if (doc && st?.dirty) return encodeText(doc.model.getValue(), st.encoding, st.bom).bytes;
  const fs = (await platformReady).fs;
  try {
    const s = await fs.stat(path);
    if (!s || s.kind !== 'file' || !isEligible(path, s.size)) return null;
    return await fs.readBytes(path);
  } catch {
    return null;
  }
}

export async function snapshotPaths(paths: string[], event: HistoryEvent, o: { label?: string; urgent?: boolean } = {}): Promise<Map<string, Revision>> {
  const out = new Map<string, Revision>();
  for (const p of new Set(paths)) {
    const bytes = await currentBytes(p);
    if (!bytes) continue;
    const rev = await snapshotBytes(p, bytes, { event, label: o.label, urgent: o.urgent ?? true });
    if (rev) out.set(p, rev);
  }
  return out;
}

export async function markDeleted(path: string, label?: string): Promise<void> {
  if (!historyConfig().enabled) return;
  await enqueue(async () => {
    const m = await readManifest(path);
    const last = m?.revs[m.revs.length - 1];
    if (!m || !last || last.deleted) return;
    m.revs.push({ id: `${Date.now().toString(36)}-${uid('d')}`, ts: Date.now(), event: 'delete', label, size: 0, stored: 0, hash: '', encoding: last.encoding, bom: last.bom, eol: last.eol, gz: false, file: '', deleted: true });
    await persist(m);
  }, false).catch((e) => log.warn('markDeleted failed', e));
}

// ---------- read path ----------
export async function listRevisions(path: string): Promise<Revision[]> {
  return ((await readManifest(path))?.revs ?? []).slice().reverse();
}

export async function revisionText(path: string, rev: Revision): Promise<string> {
  if (rev.deleted) return '';
  return decodeBytes(await readRevisionBytes(path, rev), rev.encoding as EncodingId).text;
}

export async function putLabel(path: string, revId: string | null, label: string): Promise<void> {
  if (revId) {
    await enqueue(async () => {
      const m = await readManifest(path);
      const r = m?.revs.find((x) => x.id === revId);
      if (!m || !r) return;
      r.label = label || undefined;
      await persist(m);
    }, true);
    return;
  }
  const bytes = await currentBytes(path);
  if (bytes) await snapshotBytes(path, bytes, { event: 'label', label, urgent: true, force: true });
}

async function writeBack(path: string, bytes: Uint8Array): Promise<void> {
  const fs = (await platformReady).fs;
  await fs.mkdir(dirname(path), true).catch(() => undefined);
  markOwnWrite(path);
  await fs.writeBytes(path, bytes, { atomic: true });
  if (getDoc(path)) await reloadDoc(path).catch((e) => log.warn('reload after restore failed', e));
}

/** Restores a revision to disk (the current state is snapshotted first, so a restore can itself be undone). */
export async function restoreRevision(path: string, rev: Revision, label = 'Before restore'): Promise<void> {
  await snapshotPaths([path], 'before', { label, urgent: true });
  const bytes = await readRevisionBytes(path, rev);
  await writeBack(path, bytes);
  await snapshotBytes(path, bytes, { event: 'save', label: `Restored from ${new Date(rev.ts).toLocaleString()}`, urgent: true });
}

// ---------- folder history / deleted files ----------
export async function recentChanges(folder: string | null, limit = 300): Promise<IndexEntry[]> {
  const ws = wsHashFor(folder ?? useWorkspace.getState().root ?? '');
  const idx = await loadIndex(ws);
  return Object.values(idx.files)
    .filter((e) => !folder || isUnder(folder, e.path, true))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, limit);
}

export async function deletedUnder(folder: string | null): Promise<IndexEntry[]> {
  const all = await recentChanges(folder, 5000);
  const fs = (await platformReady).fs;
  const out: IndexEntry[] = [];
  for (const e of all) if (e.deleted && !(await fs.stat(e.path).catch(() => null))) out.push(e);
  return out;
}

export async function recoverDeleted(path: string): Promise<boolean> {
  const m = await readManifest(path);
  const rev = m ? [...m.revs].reverse().find((r) => !r.deleted) : undefined;
  if (!rev) return false;
  await writeBack(path, await readRevisionBytes(path, rev));
  const bytes = await readRevisionBytes(path, rev);
  await snapshotBytes(path, bytes, { event: 'save', label: 'Recovered deleted file', urgent: true });
  return true;
}

// ---------- usage / maintenance ----------
export async function usage(): Promise<{ bytes: number; files: number; revisions: number }> {
  let bytes = 0, files = 0, revisions = 0;
  for (const ws of await listWorkspaces()) {
    const idx = await loadIndex(ws);
    for (const e of Object.values(idx.files)) { bytes += e.bytes; files++; revisions += e.n; }
  }
  return { bytes, files, revisions };
}

export async function clearHistory(): Promise<void> {
  await enqueue(async () => {
    await flushIndexes();
    await clearAllHistory();
  }, true);
  historyEvents.changed.fire('');
}

export { pathHash, pruneAll };
