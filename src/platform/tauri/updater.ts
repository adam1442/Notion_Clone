import type { UpdaterService } from '../types';
import { invoke, loadEvent } from './core';

/** Rust `update_download` / `update_cancel` / `update_apply` (src-tauri/src/update.rs). */
export class TauriUpdater implements UpdaterService {
  async download(o: Parameters<UpdaterService['download']>[0]): Promise<{ size: number }> {
    const { listen } = await loadEvent();
    // Listen BEFORE starting so the first progress event is not lost.
    const unlisten = await listen<{ received: number; total: number }>('update://progress', (e) => o.onProgress(e.payload));
    const cancel = (): void => void invoke('update_cancel').catch(() => undefined);
    if (o.signal?.aborted) cancel();
    else o.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const size = await invoke<number>('update_download', { url: o.url, dest: o.dest, maxBytes: o.maxBytes });
      return { size };
    } finally {
      unlisten();
      o.signal?.removeEventListener('abort', cancel);
    }
  }

  apply(stagedZip: string): Promise<string> {
    return invoke<string>('update_apply', { stagedZip });
  }
}
