import { platformReady } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { createLogger } from '@/core/log';
import { Emitter } from '@/core/events';
import { basename, dirname, isUnder, normalizeKey } from '@/platform/path';
import type { FsChange, Unsubscribe } from '@/platform/types';
import { useWorkspace } from '@/state/workspace.store';
import { docEvents, getDoc, getDocState, invalidateEditorConfig, patchDoc, refreshEditorConfig, reloadDoc } from './documents';

const log = createLogger('editor.external');

/** Every watcher change (before the open-document filter) — Local History records external edits / deletions from it. */
export const externalEvents = new Emitter<FsChange>();

const watched = new Map<string, { root: string; off: Unsubscribe }>();

async function handle(batch: FsChange[]): Promise<void> {
  const platform = await platformReady;
  let editorConfigChanged = false;
  for (const ch of batch) {
    externalEvents.fire(ch);
    if (basename(ch.path).toLowerCase() === '.editorconfig') {
      invalidateEditorConfig(ch.path);
      editorConfigChanged = true;
      continue;
    }
    if (ch.type === 'renamed' && ch.oldPath && getDoc(ch.oldPath)) patchDoc(normalizeKey(ch.oldPath), { external: 'deleted' });
    const doc = getDoc(ch.path);
    if (!doc) continue;
    if (ch.type === 'deleted') {
      patchDoc(doc.key, { external: 'deleted' });
      continue;
    }
    if (ch.type === 'renamed') continue;
    const st = await platform.fs.stat(ch.path);
    if (!st) {
      patchDoc(doc.key, { external: 'deleted' });
      continue;
    }
    if (Math.abs(st.mtimeMs - doc.mtimeMs) < 1 && getDocState(doc.path)?.external !== 'deleted') continue; // our own write
    if (getDocState(doc.path)?.dirty || getSetting<string>('system.fileReload') === 'prompt') patchDoc(doc.key, { external: 'changed' });
    else await reloadDoc(doc.path).catch((err) => log.warn('reload failed', err));
  }
  if (editorConfigChanged) void refreshEditorConfig();
}

/** Makes sure a watcher covers `path` (workspace root when inside it, otherwise the file's directory). */
export async function ensureWatching(path: string): Promise<void> {
  for (const w of watched.values()) if (isUnder(w.root, path)) return;
  const wsRoot = useWorkspace.getState().root;
  const root = wsRoot && isUnder(wsRoot, path) ? wsRoot : dirname(path);
  const key = normalizeKey(root);
  if (watched.has(key)) return;
  const platform = await platformReady;
  const off = await platform.fs.watch(root, (batch) => void handle(batch), { ignore: ['**/.git/**', '**/node_modules/**', '**/bin/**', '**/obj/**'] });
  watched.set(key, { root, off });
}

export function startExternalWatch(): () => void {
  const sub = docEvents.opened.event((doc) => void ensureWatching(doc.path));
  const unsubWs = useWorkspace.subscribe((s, prev) => {
    if (s.root && s.root !== prev.root) void ensureWatching(`${s.root}/.`);
  });
  return () => {
    sub();
    unsubWs();
    watched.forEach((w) => w.off());
    watched.clear();
  };
}
