import { platformReady } from '@/app/services';
import { scheduleIdle } from '@/core/async';
import { createLogger } from '@/core/log';
import { docEvents, getDoc, getDocState, listDocs, type Doc } from '@/features/editor/service/documents';
import { cyrb53 } from '@/features/history/hash';
import { currentWsHash, historyRoot, wsHashFor } from '@/features/history/storage';
import { join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { isPowerSave } from '@/features/resources/powerSave';
import { journalCapBytes, journalDelayMs } from './settings';
import type { JournalEntry } from './types';

/** Dirty-buffer journal. Never on the typing path: edits only (re)arm a debounce timer; the write happens in idle time. */
const log = createLogger('recovery.journal');
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const written = new Map<string, { dir: string; name: string; bytes: number }>();
let warnedCap = false;
const enc = new TextEncoder();

export async function recoveryRoot(): Promise<string> {
  return join((await historyRoot()).replace(/[/\\]history$/, ''), 'recovery');
}

const nameOf = (key: string): string => `${cyrb53(key)}.json`;

async function write(path: string): Promise<void> {
  const doc = getDoc(path);
  const st = getDocState(path);
  if (!doc || !st) return;
  if (!st.dirty) return void (await remove(doc.key));
  const text = doc.model.getValue();
  if (text.length > 8_000_000) return;
  const entry: JournalEntry = { v: 1, path, text, encoding: st.encoding, bom: st.bom, eol: st.eol, savedAt: Date.now(), diskMtime: doc.mtimeMs, diskSize: st.sizeBytes };
  const bytes = enc.encode(JSON.stringify(entry));
  const prev = written.get(doc.key)?.bytes ?? 0;
  let total = bytes.length - prev;
  written.forEach((w) => (total += w.bytes));
  if (total > journalCapBytes()) {
    if (!warnedCap) {
      warnedCap = true;
      notify({ kind: 'warning', title: 'Recovery journal is full', message: 'Unsaved changes of some files are no longer journaled. Save your work or raise the cap in Settings ▸ Editor ▸ Hot Exit & Recovery.', timeoutMs: 8000 });
    }
    return;
  }
  const dir = join(await recoveryRoot(), wsHashFor(path));
  const fs = (await platformReady).fs;
  await fs.mkdir(dir, true);
  await fs.writeBytes(join(dir, nameOf(doc.key)), bytes, { atomic: true });
  written.set(doc.key, { dir, name: nameOf(doc.key), bytes: bytes.length });
}

export async function remove(key: string): Promise<void> {
  const t = timers.get(key);
  if (t) clearTimeout(t);
  timers.delete(key);
  const w = written.get(key);
  if (!w) return;
  written.delete(key);
  await (await platformReady).fs.remove(join(w.dir, w.name)).catch(() => undefined);
}

function arm(doc: Doc): void {
  const prev = timers.get(doc.key);
  if (prev) clearTimeout(prev);
  timers.set(doc.key, setTimeout(() => {
    timers.delete(doc.key);
    scheduleIdle(() => void write(doc.path).catch((e) => log.warn('journal write failed', e)), 1500);
  }, isPowerSave() ? journalDelayMs() * 2 : journalDelayMs()));
}

export function installJournal(): void {
  docEvents.contentChanged.event((doc) => { if (getDocState(doc.path)?.dirty) arm(doc); });
  docEvents.dirtyChanged.event((doc) => { if (!getDocState(doc.path)?.dirty) void remove(doc.key); });
  docEvents.disposed.event((key) => void remove(key));
}

/** Writes every dirty buffer now (exit with hot exit, or before the app hangs on purpose). */
export async function flushJournal(): Promise<void> {
  for (const doc of listDocs()) {
    if (!getDocState(doc.path)?.dirty) continue;
    const t = timers.get(doc.key);
    if (t) clearTimeout(t);
    timers.delete(doc.key);
    await write(doc.path).catch((e) => log.warn('flush failed', e));
  }
}

/** All journal entries of the current workspace (and files outside any workspace). */
export async function listJournal(): Promise<{ dir: string; name: string; entry: JournalEntry }[]> {
  const fs = (await platformReady).fs;
  const root = await recoveryRoot();
  const out: { dir: string; name: string; entry: JournalEntry }[] = [];
  for (const ws of new Set([currentWsHash(), cyrb53('_external')])) {
    const dir = join(root, ws);
    if (!(await fs.stat(dir))) continue;
    for (const e of await fs.readDir(dir)) {
      if (e.kind !== 'file' || !e.name.endsWith('.json')) continue;
      try {
        const entry = JSON.parse(new TextDecoder().decode(await fs.readBytes(e.path))) as JournalEntry;
        if (entry.v === 1 && typeof entry.path === 'string') out.push({ dir, name: e.name, entry });
      } catch {
        await fs.remove(e.path).catch(() => undefined); // corrupt (half-written) entry
      }
    }
  }
  return out;
}

export async function removeJournalFile(dir: string, name: string): Promise<void> {
  await (await platformReady).fs.remove(join(dir, name)).catch(() => undefined);
  for (const [k, w] of written) if (w.dir === dir && w.name === name) written.delete(k);
}

/** Orderly exit: removes the entries this session wrote (entries of an unresolved earlier crash stay until the user decides). */
export async function clearJournal(): Promise<void> {
  timers.forEach(clearTimeout);
  timers.clear();
  for (const w of Array.from(written.values())) await removeJournalFile(w.dir, w.name);
  written.clear();
}
