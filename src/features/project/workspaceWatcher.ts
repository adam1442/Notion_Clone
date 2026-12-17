/** One recursive watcher on the workspace root (ignore list applied), coalesced into 150 ms batches. */
import { platformReady } from '@/app/services';
import { Emitter } from '@/core/events';
import { normalizeKey } from '@/platform/path';
import type { FsChange, Unsubscribe } from '@/platform/types';

export const WATCH_IGNORE = ['.git', 'node_modules', '.vs', '.idea', 'bin', 'obj'];
const BATCH_MS = 150;

const emitter = new Emitter<FsChange[]>();
let off: Unsubscribe | null = null;
let pending = new Map<string, FsChange>();
let timer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;

function flush(): void {
  timer = null;
  const batch = Array.from(pending.values());
  pending = new Map();
  if (batch.length) emitter.fire(batch);
}

export const workspaceWatcher = {
  /** Subscribe to coalesced batches. */
  subscribe: emitter.event,

  async start(root: string): Promise<void> {
    this.stop();
    const gen = ++generation;
    const fs = (await platformReady).fs;
    const unsub = await fs.watch(
      root,
      (batch) => {
        for (const c of batch) {
          const key = `${c.type}|${normalizeKey(c.path)}`;
          pending.set(key, c);
        }
        timer ??= setTimeout(flush, BATCH_MS);
      },
      { ignore: WATCH_IGNORE },
    );
    if (gen !== generation) unsub();
    else off = unsub;
  },

  stop(): void {
    generation++;
    off?.();
    off = null;
    if (timer) clearTimeout(timer);
    timer = null;
    pending = new Map();
  },
};
