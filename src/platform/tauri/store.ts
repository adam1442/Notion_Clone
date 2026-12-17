import type { KeyValueStore } from '../types';
import { invoke } from './core';

/** JSON files in `<data>/settings/` (atomic writes, cached in Rust). */
export class TauriStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    const v = await invoke<T | null>('store_get', { key });
    return v === null || v === undefined ? undefined : v;
  }

  async set<T>(key: string, v: T): Promise<void> {
    await invoke<void>('store_set', { key, value: v ?? null });
  }

  async delete(key: string): Promise<void> {
    await invoke<void>('store_delete', { key });
  }
}
