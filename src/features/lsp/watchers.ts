import { platformReady } from '@/app/services';
import { relative, toFileUri } from '@/platform/path';
import type { FsChange } from '@/platform/types';
import type { LspClient } from './LspClient';

const IGNORED = /(^|\/)(bin|obj|\.git|node_modules|\.vs|\.idea)(\/|$)/;

/** FS watcher → batched `workspace/didChangeWatchedFiles` (1 created, 2 changed, 3 deleted), ignoring bin/obj/.git. */
export async function startFileWatcher(client: LspClient, root: string): Promise<() => void> {
  const fs = (await platformReady).fs;
  const pending = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    timer = null;
    if (!pending.size) return;
    const changes = Array.from(pending, ([path, type]) => ({ uri: toFileUri(path), type }));
    pending.clear();
    client.notify('workspace/didChangeWatchedFiles', { changes });
  };
  const queue = (path: string, type: number): void => {
    let rel: string;
    try {
      rel = relative(root, path);
    } catch {
      rel = path;
    }
    if (IGNORED.test(rel)) return;
    pending.set(path, type);
    timer ??= setTimeout(flush, 120);
  };
  const off = await fs.watch(root, (batch: FsChange[]) => {
    for (const c of batch) {
      if (c.type === 'renamed' && c.oldPath) {
        queue(c.oldPath, 3);
        queue(c.path, 1);
      } else queue(c.path, c.type === 'created' ? 1 : c.type === 'deleted' ? 3 : 2);
    }
  });
  return () => {
    off();
    if (timer) clearTimeout(timer);
  };
}
