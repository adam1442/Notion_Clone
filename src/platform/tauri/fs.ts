import type { DirEntry, FileStat, FileSystemService, FsChange, Unsubscribe } from '../types';
import { notify } from '@/state/notifications.store';
import { EventRouter, invoke, newId, toFsError } from './core';

interface ChangesPayload { id: string; changes: FsChange[] }
const changes = new EventRouter<ChangesPayload>('fs://changes');
const overflows = new EventRouter<{ id: string }>('fs://overflow');
let lastOverflowToast = 0;

/** Native filesystem (Rust `fs_*` commands). Paths are forward-slash; Rust converts at the boundary. */
export class TauriFs implements FileSystemService {
  async readBytes(path: string): Promise<Uint8Array> {
    try {
      const buf = await invoke<ArrayBuffer | number[]>('fs_read_bytes', { path });
      return Array.isArray(buf) ? Uint8Array.from(buf) : new Uint8Array(buf);
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async writeBytes(path: string, data: Uint8Array, opts?: { atomic?: boolean }): Promise<void> {
    try {
      // Raw body + headers: file contents never pass through JSON/base64.
      await invoke<void>('fs_write_bytes', data, { headers: { path: encodeURIComponent(path), atomic: opts?.atomic ? '1' : '0' } });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async stat(path: string): Promise<FileStat | null> {
    try {
      return await invoke<FileStat | null>('fs_stat', { path });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async readDir(path: string): Promise<DirEntry[]> {
    try {
      return await invoke<DirEntry[]>('fs_read_dir', { path });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async mkdir(path: string, recursive?: boolean): Promise<void> {
    try {
      await invoke<void>('fs_mkdir', { path, recursive: recursive ?? false });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async remove(path: string, opts?: { recursive?: boolean; toTrash?: boolean }): Promise<void> {
    try {
      await invoke<void>('fs_remove', { path, recursive: opts?.recursive ?? false, toTrash: opts?.toTrash ?? false });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async rename(from: string, to: string): Promise<void> {
    try {
      await invoke<void>('fs_rename', { from, to });
    } catch (e) {
      throw toFsError(e, from);
    }
  }

  async copy(from: string, to: string): Promise<void> {
    try {
      await invoke<void>('fs_copy', { from, to });
    } catch (e) {
      throw toFsError(e, from);
    }
  }

  async watch(root: string, onChange: (batch: FsChange[]) => void, opts?: { ignore?: string[] }): Promise<Unsubscribe> {
    const id = newId('w');
    const off = await changes.add(id, (p) => {
      try {
        onChange(p.changes);
      } catch (e) {
        console.error('[fs.watch] listener threw', e);
      }
    });
    // The OS dropped events (watcher buffer overflow): tell the user once in a while and hand the listener a synthetic
    // change for the root so it can re-read what it shows.
    const offOverflow = await overflows.add(id, () => {
      const now = Date.now();
      if (now - lastOverflowToast > 30_000) {
        lastOverflowToast = now;
        notify({ kind: 'warning', title: 'Too many file changes at once', message: 'Some changes may not be shown yet. Use Reload from Disk / refresh the Explorer if the tree looks stale.', timeoutMs: 8000 });
      }
      try {
        onChange([{ type: 'modified', path: root }]);
      } catch (e) {
        console.error('[fs.watch] listener threw', e);
      }
    });
    try {
      await invoke<void>('fs_watch', { id, root, ignore: opts?.ignore ?? [] });
    } catch (e) {
      off();
      offOverflow();
      throw toFsError(e, root);
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      off();
      offOverflow();
      void invoke<void>('fs_unwatch', { id }).catch(() => undefined);
    };
  }

  /** Drops every native watcher (called on page hide / reload). */
  async dispose(): Promise<void> {
    await invoke<void>('fs_dispose').catch(() => undefined);
  }
}
