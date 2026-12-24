import { join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import type { PluginStorage } from '../api/types';
import { decodeUtf8 } from '../packaging/contents';
import { DATA_QUOTA_BYTES } from './repository';

export class QuotaExceededError extends Error {
  constructor(readonly limit: number) {
    super(`Plugin storage quota of ${Math.round(limit / 1024 / 1024)} MiB exceeded`);
    this.name = 'QuotaExceededError';
  }
}

/**
 * Plugin-private key/value storage in `<plugins>/data/<id>/store.json`, JSON values only.
 * Writes are serialised and atomic; the total serialised size is capped by `quota`.
 */
export class PluginDataStore implements PluginStorage {
  private cache: Record<string, unknown> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly fs: FileSystemService, private readonly dir: string, private readonly quota = DATA_QUOTA_BYTES) {}

  private get file(): string {
    return join(this.dir, 'store.json');
  }

  private async load(): Promise<Record<string, unknown>> {
    if (this.cache) return this.cache;
    let data: Record<string, unknown> = {};
    if (await this.fs.stat(this.file)) {
      try {
        const text = decodeUtf8(await this.fs.readBytes(this.file));
        const parsed: unknown = text ? JSON.parse(text) : {};
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
      } catch {
        data = {}; // a corrupt store is treated as empty rather than breaking the plugin forever
      }
    }
    this.cache = data;
    return data;
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async flush(data: Record<string, unknown>): Promise<void> {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    if (bytes.length > this.quota) throw new QuotaExceededError(this.quota);
    await this.fs.mkdir(this.dir, true);
    await this.fs.writeBytes(this.file, bytes, { atomic: true });
  }

  get<T = unknown>(key: string): Promise<T | undefined> {
    return this.serial(async () => {
      const data = await this.load();
      const value = Object.hasOwn(data, key) ? data[key] : undefined;
      return value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as T);
    });
  }

  set(key: string, value: unknown): Promise<void> {
    return this.serial(async () => {
      if (value === undefined) throw new TypeError('undefined cannot be stored; use delete()');
      const data = await this.load();
      const next = { ...data, [key]: JSON.parse(JSON.stringify(value)) as unknown };
      await this.flush(next); // throws before touching the cache when over quota
      this.cache = next;
    });
  }

  delete(key: string): Promise<void> {
    return this.serial(async () => {
      const data = await this.load();
      if (!Object.hasOwn(data, key)) return;
      const { [key]: _removed, ...rest } = data;
      await this.flush(rest);
      this.cache = rest;
    });
  }

  keys(): Promise<string[]> {
    return this.serial(async () => Object.keys(await this.load()));
  }
}
