import { createLogger } from '@/core/log';
import { historyConfig, type HistoryConfig } from './settings';
import { entryFromManifest, flushIndexes, listWorkspaces, loadIndex, markIndexDirty, readManifestAt, removeBlobAt, removeDirAt, writeManifestAt } from './storage';
import type { FileManifest, Revision } from './types';

const log = createLogger('history.prune');

/** Never pruned: the newest revision and the newest real (non-deletion) version, so deleted files stay recoverable. */
function protectedIds(m: FileManifest): Set<string> {
  const s = new Set<string>();
  const last = m.revs[m.revs.length - 1];
  if (last) s.add(last.id);
  for (let i = m.revs.length - 1; i >= 0; i--) if (!m.revs[i].deleted) { s.add(m.revs[i].id); break; }
  return s;
}

/** Age + count retention. Returns the blobs that are no longer referenced. Labelled revisions survive age pruning. */
export function applyRetention(m: FileManifest, cfg: Pick<HistoryConfig, 'maxRevisions' | 'maxAgeMs'>, now = Date.now()): string[] {
  const keep = protectedIds(m);
  const before = new Set(m.revs.map((r) => r.file));
  m.revs = m.revs.filter((r) => keep.has(r.id) || r.label || now - r.ts <= cfg.maxAgeMs);
  let over = m.revs.length - cfg.maxRevisions;
  if (over > 0) {
    m.revs = m.revs.filter((r) => {
      if (over > 0 && !keep.has(r.id) && !r.label) {
        over--;
        return false;
      }
      return true;
    });
  }
  const after = new Set(m.revs.map((r) => r.file));
  return Array.from(before).filter((f) => f && !after.has(f));
}

/** Removes the single oldest unprotected revision; returns the bytes freed or -1 when nothing can be removed. */
function dropOldest(m: FileManifest): { orphans: string[]; rev: Revision } | null {
  const keep = protectedIds(m);
  const i = m.revs.findIndex((r) => !keep.has(r.id) && !r.label);
  if (i < 0) return null;
  const [rev] = m.revs.splice(i, 1);
  const still = m.revs.some((r) => r.file === rev.file);
  return { orphans: rev.file && !still ? [rev.file] : [], rev };
}

export interface PruneReport { revisionsRemoved: number; bytesBefore: number; bytesAfter: number }

/** Retention for every file whose summary says it is over the limits, then LRU eviction (oldest revision first) down to the size cap. */
export async function pruneAll(): Promise<PruneReport> {
  const cfg = historyConfig();
  const now = Date.now();
  const report: PruneReport = { revisionsRemoved: 0, bytesBefore: 0, bytesAfter: 0 };
  const rows: { ws: string; ph: string; entry: ReturnType<typeof entryFromManifest> & object }[] = [];
  for (const ws of await listWorkspaces()) {
    const idx = await loadIndex(ws);
    for (const [ph, entry] of Object.entries(idx.files)) {
      report.bytesBefore += entry.bytes;
      if (entry.oldest < now - cfg.maxAgeMs || entry.n > cfg.maxRevisions) {
        const m = await readManifestAt(ws, ph);
        if (!m) { delete idx.files[ph]; markIndexDirty(ws); continue; }
        const n = m.revs.length;
        const orphans = applyRetention(m, cfg, now);
        report.revisionsRemoved += n - m.revs.length;
        for (const f of orphans) await removeBlobAt(ws, ph, f);
        const e = entryFromManifest(m);
        if (e) { await writeManifestAt(ws, ph, m); idx.files[ph] = e; } else { await removeDirAt(ws, ph); delete idx.files[ph]; }
        markIndexDirty(ws);
      }
      if (idx.files[ph]) rows.push({ ws, ph, entry: idx.files[ph] });
    }
  }
  let total = rows.reduce((a, r) => a + r.entry.bytes, 0);
  const exhausted = new Set<string>();
  for (let guard = 0; total > cfg.maxTotalBytes && guard < 20_000; guard++) {
    let pick: (typeof rows)[number] | null = null;
    for (const r of rows) if (!exhausted.has(r.ws + r.ph) && (!pick || r.entry.oldest < pick.entry.oldest)) pick = r;
    if (!pick) break;
    const m = await readManifestAt(pick.ws, pick.ph);
    const dropped = m ? dropOldest(m) : null;
    if (!m || !dropped) { exhausted.add(pick.ws + pick.ph); continue; }
    for (const f of dropped.orphans) await removeBlobAt(pick.ws, pick.ph, f);
    await writeManifestAt(pick.ws, pick.ph, m);
    const e = entryFromManifest(m);
    if (e) {
      total -= pick.entry.bytes - e.bytes;
      Object.assign(pick.entry, e);
    }
    report.revisionsRemoved++;
    markIndexDirty(pick.ws);
  }
  report.bytesAfter = total;
  await flushIndexes();
  log.info(`pruned ${report.revisionsRemoved} revision(s): ${report.bytesBefore} → ${report.bytesAfter} bytes`);
  return report;
}
