import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';

/** Key/value persistence for preferences, UI state and one-off flags (e.g. `seeded`). */
export interface SettingsRepo {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  clear(): Promise<void>;
}

export const SETTING_KEYS = {
  prefs: 'prefs',
  ui: 'ui',
  seeded: 'seeded',
  recent: 'recent',
  autosave: 'autosave',
} as const;

export function createSettingsRepo(db: DaftarDB): SettingsRepo {
  return {
    get: async (key) => (await db.settings.get(key))?.value,
    set: async (key, value) => {
      await db.settings.put({ key, value });
    },
    clear: () => db.settings.clear(),
  };
}

export const settingsRepo: SettingsRepo = createSettingsRepo(getDb());
