import type { KeyValueStore } from '../types';

const PREFIX = 'kekenik:';

export class LocalStorageStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    } catch {
      return undefined;
    }
  }
  async set<T>(key: string, v: T): Promise<void> {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(v));
    } catch {
      /* quota or private mode: persistence is best-effort */
    }
  }
  async delete(key: string): Promise<void> {
    localStorage.removeItem(PREFIX + key);
  }
}
