import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { encodeText } from '@/features/editor/io/encoding';
import { getDoc, getDocState, type Doc } from '@/features/editor/service/documents';
import { useGit } from '@/features/git/controller';
import { isPowerSave } from '@/features/resources/powerSave';
import { isUnder, normalizeKey, relative } from '@/platform/path';
import type { FsChange } from '@/platform/types';
import { historyConfig } from './settings';
import { isOwnWrite, markDeleted, markOwnWrite, recentChanges, snapshotBytes } from './service';
import { loadIndex, pathHash, wsHashFor } from './storage';

const log = createLogger('history.triggers');
const baselined = new Set<string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function isUntracked(path: string): boolean {
  const g = useGit.getState();
  if (!g.root || !g.status || !isUnder(g.root, path)) return false;
  const rel = relative(g.root, path);
  return g.status.changes.some((c) => c.kind === 'untracked' && (c.path === rel || rel.startsWith(c.path.endsWith('/') ? c.path : `${c.path}/`)));
}

const skip = (path: string): boolean => {
  const cfg = historyConfig();
  return !cfg.enabled || (!cfg.includeUntracked && isUntracked(path));
};

/** Called right after a successful save with the exact bytes that were written. */
export function onSaved(path: string, bytes: Uint8Array): void {
  markOwnWrite(path);
  if (skip(path)) return;
  void snapshotBytes(path, bytes, { event: 'save' });
}

/** First time a file becomes dirty and has no history yet: keep the on-disk content as the baseline revision. */
export async function onFirstDirty(path: string): Promise<void> {
  const key = normalizeKey(path);
  if (baselined.has(key) || skip(path)) return;
  baselined.add(key);
  if ((await loadIndex(wsHashFor(path))).files[pathHash(path)]) return;
  try {
    const fs = (await platformReady).fs;
    const st = await fs.stat(path);
    if (!st || st.kind !== 'file') return;
    void snapshotBytes(path, await fs.readBytes(path), { event: 'initial', label: 'Original' });
  } catch (e) {
    log.warn('baseline failed', e);
  }
}

export async function onExternal(ch: FsChange): Promise<void> {
  if (!historyConfig().enabled || isOwnWrite(ch.path)) return;
  if (ch.type === 'renamed' && ch.oldPath) {
    await markDeleted(ch.oldPath, `Renamed to ${ch.path}`);
    for (const e of await recentChanges(ch.oldPath, 2000)) if (!e.deleted) await markDeleted(e.path, 'Folder renamed');
  }
  if (ch.type === 'deleted') {
    await markDeleted(ch.path, 'Deleted outside the editor');
    for (const e of await recentChanges(ch.path, 2000)) if (!e.deleted && normalizeKey(e.path) !== normalizeKey(ch.path)) await markDeleted(e.path, 'Deleted outside the editor');
    return;
  }
  if (skip(ch.path)) return;
  const known = !!getDoc(ch.path) || !!(await loadIndex(wsHashFor(ch.path))).files[pathHash(ch.path)];
  if (!known) return;
  const fs = (await platformReady).fs;
  const st = await fs.stat(ch.path).catch(() => null);
  if (!st || st.kind !== 'file') return;
  await snapshotBytes(ch.path, await fs.readBytes(ch.path), { event: 'external' });
}

/** “Every N minutes of dirty editing”: one timer per dirty file, armed by the first edit, gone after it fires. */
export function armInterval(doc: Doc): void {
  const cfg = historyConfig();
  if (cfg.mode !== 'interval' || !cfg.enabled || isPowerSave() || timers.has(doc.key)) return;
  timers.set(doc.key, setTimeout(() => {
    timers.delete(doc.key);
    const st = getDocState(doc.path);
    if (!st?.dirty || skip(doc.path)) return;
    void snapshotBytes(doc.path, encodeText(doc.model.getValue(), st.encoding, st.bom).bytes, { event: 'auto' });
  }, Math.max(1, cfg.intervalMinutes) * 60_000));
}
