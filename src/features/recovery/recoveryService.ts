import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { decodeBytes, encodeText, type EncodingId } from '@/features/editor/io/encoding';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { getDoc, getDocState, patchDoc } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { useSafetyUi } from '@/features/history/uiStore';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { clearJournal, listJournal, recoveryRoot, removeJournalFile } from './journal';
import { hotExitMode } from './settings';
import type { RecoveryItem } from './types';

const log = createLogger('recovery');
const norm = (s: string): string => s.replace(/\r\n/g, '\n');

const lockPath = async (): Promise<string> => join(await recoveryRoot(), 'session.lock');

/** Writes the lock; returns whether a lock from a previous run existed (= that run did not exit in an orderly way). */
async function takeLock(): Promise<boolean> {
  const fs = (await platformReady).fs;
  const p = await lockPath();
  const existed = !!(await fs.stat(p));
  await fs.mkdir(dirname(p), true);
  await fs.writeBytes(p, new TextEncoder().encode(JSON.stringify({ startedAt: Date.now() })), { atomic: true });
  return existed;
}

export async function releaseLock(): Promise<void> {
  await (await platformReady).fs.remove(await lockPath()).catch(() => undefined);
}

/** Entries that really differ from disk (identical ones are dropped silently). */
export async function buildItems(): Promise<RecoveryItem[]> {
  const fs = (await platformReady).fs;
  const items: RecoveryItem[] = [];
  for (const j of await listJournal()) {
    const st = await fs.stat(j.entry.path).catch(() => null);
    let diskText: string | null = null;
    if (st?.kind === 'file') diskText = decodeBytes(await fs.readBytes(j.entry.path).catch(() => new Uint8Array())).text;
    if (diskText !== null && norm(diskText) === norm(j.entry.text)) { await removeJournalFile(j.dir, j.name); continue; }
    items.push({ id: `${j.dir}/${j.name}`, fileName: j.name, dir: j.dir, entry: j.entry, exists: !!st, diskText, diskChanged: !!st && Math.abs(st.mtimeMs - j.entry.diskMtime) > 1 });
  }
  return items;
}

/** Opens each file as a dirty tab holding the journaled text (missing files are re-created first). */
export async function recoverItems(items: RecoveryItem[]): Promise<number> {
  const fs = (await platformReady).fs;
  const monaco = await loadMonaco();
  let n = 0;
  for (const it of items) {
    const e = it.entry;
    try {
      if (!it.exists) {
        await fs.mkdir(dirname(e.path), true);
        await fs.writeBytes(e.path, encodeText(e.text, e.encoding as EncodingId, e.bom).bytes, { atomic: true });
      }
      await EditorService.openFile(e.path);
      const doc = getDoc(e.path);
      if (!doc) continue;
      if (it.exists && !getDocState(e.path)?.dirty) {
        doc.model.pushEditOperations([], [{ range: doc.model.getFullModelRange(), text: e.text }], () => null);
        doc.model.pushStackElement();
        doc.model.setEOL(e.eol === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
        patchDoc(doc.key, { encoding: e.encoding as EncodingId, bom: e.bom });
      }
      n++;
    } catch (err) {
      log.warn(`recover failed for ${e.path}`, err);
    }
  }
  return n;
}

export async function discardItems(items: RecoveryItem[]): Promise<void> {
  for (const it of items) await removeJournalFile(it.dir, it.fileName);
}

/** Manual entry point (File ▸ Recover Unsaved Changes…): lists whatever is currently journaled. */
export async function showRecovery(): Promise<void> {
  const items = await buildItems();
  if (items.length === 0) return void notify({ kind: 'info', title: 'Recover Unsaved Changes', message: 'No journaled unsaved changes differ from the files on disk.', timeoutMs: 3000 });
  useSafetyUi.setState({ recovery: items });
}

/** Runs once after the workspace was restored. */
export async function startRecoveryCheck(): Promise<void> {
  try {
    const crashed = await takeLock();
    const items = await buildItems();
    if (items.length === 0) return;
    if (hotExitMode() === 'remember') {
      const n = await recoverItems(items);
      if (n) notify({ kind: 'info', title: 'Unsaved changes restored', message: `${n} file${n === 1 ? '' : 's'} reopened with unsaved changes (hot exit).`, timeoutMs: 5000 });
      return;
    }
    // An entry can only exist after a crash (lock left behind) or after “Decide Later” in an earlier dialog — offer it in both cases.
    log.info(`recovery: ${items.length} journaled buffer(s), previous exit ${crashed ? 'unclean' : 'orderly'}`);
    useSafetyUi.setState({ recovery: items });
  } catch (e) {
    log.warn('recovery check failed', e);
  }
}

export { clearJournal };
