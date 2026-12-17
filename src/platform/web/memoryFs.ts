import { FsError } from '../errors';
import { compileIgnore } from '../glob';
import { basename, dirname, isRoot, isUnder, normalize, normalizeKey } from '../path';
import type { DirEntry, FileStat, FileSystemService, FsChange, Unsubscribe } from '../types';

interface MemNode {
  /** Display path (original casing). */
  path: string;
  parentKey: string;
  kind: 'file' | 'dir';
  data: Uint8Array;
  mtimeMs: number;
}

interface Watcher {
  root: string;
  ignored: (rel: string, isDir: boolean) => boolean;
  cb: (batch: FsChange[]) => void;
}

const FLUSH_MS = 30;

/** In-memory tree used by the web build. Watchers receive real, coalesced `FsChange` batches. */
export class MemoryFs implements FileSystemService {
  private readonly nodes = new Map<string, MemNode>();
  private readonly watchers = new Set<Watcher>();
  private pending: FsChange[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  private get(path: string): MemNode | undefined {
    return this.nodes.get(normalizeKey(path));
  }

  private requireDirExists(path: string): void {
    if (isRoot(path)) return;
    const n = this.get(path);
    if (!n) throw new FsError('ENOENT', path);
    if (n.kind !== 'dir') throw new FsError('ENOTDIR', path);
  }

  private descendants(path: string): MemNode[] {
    return Array.from(this.nodes.values()).filter((n) => isUnder(path, n.path));
  }

  private emit(change: FsChange): void {
    this.pending.push(change);
    if (this.timer === null) this.timer = setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush(): void {
    this.timer = null;
    const batch: FsChange[] = [];
    const seen = new Set<string>();
    for (const c of this.pending) {
      const k = `${c.type}|${normalizeKey(c.path)}`;
      if (!seen.has(k)) {
        seen.add(k);
        batch.push(c);
      }
    }
    this.pending = [];
    for (const w of this.watchers) {
      const mine = batch.filter((c) => {
        if (!isUnder(w.root, c.path)) return false;
        const rel = normalizeKey(c.path).slice(normalizeKey(w.root).replace(/\/$/, '').length + 1);
        return !w.ignored(rel, false);
      });
      if (mine.length > 0) w.cb(mine);
    }
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const n = this.get(path);
    if (!n) throw new FsError('ENOENT', path);
    if (n.kind === 'dir') throw new FsError('EISDIR', path);
    return n.data.slice();
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    const p = normalize(path);
    this.requireDirExists(dirname(p));
    const existing = this.get(p);
    if (existing?.kind === 'dir') throw new FsError('EISDIR', p);
    const now = Date.now();
    this.nodes.set(normalizeKey(p), {
      path: existing?.path ?? p,
      parentKey: normalizeKey(dirname(p)),
      kind: 'file',
      data: data.slice(),
      mtimeMs: now,
    });
    this.emit({ type: existing ? 'modified' : 'created', path: p });
  }

  async stat(path: string): Promise<FileStat | null> {
    if (isRoot(path)) return { path: normalize(path), kind: 'dir', size: 0, mtimeMs: 0 };
    const n = this.get(path);
    return n ? { path: n.path, kind: n.kind, size: n.data.length, mtimeMs: n.mtimeMs } : null;
  }

  async readDir(path: string): Promise<DirEntry[]> {
    this.requireDirExists(path);
    const key = normalizeKey(path);
    const out: DirEntry[] = [];
    for (const n of this.nodes.values()) {
      if (n.parentKey === key) {
        out.push({ name: basename(n.path), path: n.path, kind: n.kind, size: n.data.length, mtimeMs: n.mtimeMs });
      }
    }
    return out;
  }

  async mkdir(path: string, recursive = false): Promise<void> {
    const p = normalize(path);
    if (isRoot(p)) return;
    const existing = this.get(p);
    if (existing) {
      if (existing.kind === 'file') throw new FsError('EEXIST', p);
      if (!recursive) throw new FsError('EEXIST', p);
      return;
    }
    const parent = dirname(p);
    if (recursive) await this.mkdir(parent, true);
    else this.requireDirExists(parent);
    this.nodes.set(normalizeKey(p), {
      path: p,
      parentKey: normalizeKey(parent),
      kind: 'dir',
      data: new Uint8Array(0),
      mtimeMs: Date.now(),
    });
    this.emit({ type: 'created', path: p });
  }

  async remove(path: string, opts?: { recursive?: boolean }): Promise<void> {
    const n = this.get(path);
    if (!n) throw new FsError('ENOENT', path);
    const kids = n.kind === 'dir' ? this.descendants(n.path) : [];
    if (kids.length > 0 && !opts?.recursive) throw new FsError('ENOTEMPTY', path);
    for (const k of kids) this.nodes.delete(normalizeKey(k.path));
    this.nodes.delete(normalizeKey(n.path));
    this.emit({ type: 'deleted', path: n.path });
  }

  async rename(from: string, to: string): Promise<void> {
    const src = this.get(from);
    if (!src) throw new FsError('ENOENT', from);
    const dest = normalize(to);
    this.requireDirExists(dirname(dest));
    if (this.get(dest) && normalizeKey(from) !== normalizeKey(dest)) throw new FsError('EEXIST', dest);
    if (isUnder(src.path, dest, true)) throw new FsError('EINVAL', dest);
    const moving = [src, ...this.descendants(src.path)];
    for (const n of moving) this.nodes.delete(normalizeKey(n.path));
    const oldRoot = src.path;
    for (const n of moving) {
      const newPath = n === src ? dest : normalize(dest + n.path.slice(oldRoot.length));
      this.nodes.set(normalizeKey(newPath), { ...n, path: newPath, parentKey: normalizeKey(dirname(newPath)) });
    }
    this.emit({ type: 'renamed', path: dest, oldPath: oldRoot });
  }

  async copy(from: string, to: string): Promise<void> {
    const src = this.get(from);
    if (!src) throw new FsError('ENOENT', from);
    const dest = normalize(to);
    this.requireDirExists(dirname(dest));
    if (this.get(dest)) throw new FsError('EEXIST', dest);
    if (isUnder(src.path, dest, true)) throw new FsError('EINVAL', dest);
    for (const n of [src, ...this.descendants(src.path)]) {
      const newPath = n === src ? dest : normalize(dest + n.path.slice(src.path.length));
      this.nodes.set(normalizeKey(newPath), {
        ...n,
        path: newPath,
        parentKey: normalizeKey(dirname(newPath)),
        data: n.data.slice(),
        mtimeMs: Date.now(),
      });
    }
    this.emit({ type: 'created', path: dest });
  }

  async watch(root: string, onChange: (batch: FsChange[]) => void, opts?: { ignore?: string[] }): Promise<Unsubscribe> {
    const w: Watcher = { root: normalize(root), ignored: compileIgnore(opts?.ignore ?? []), cb: onChange };
    this.watchers.add(w);
    return () => {
      this.watchers.delete(w);
    };
  }

  /** Synchronous helper for search/ignore engines: all file paths under `root`. */
  listAllFiles(root: string): string[] {
    return this.descendants(root).filter((n) => n.kind === 'file').map((n) => n.path);
  }
}
