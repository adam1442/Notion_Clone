import { clampSidebarWidth, parsePrefs } from '../model/schema';
import type { Prefs } from '../model/types';

/**
 * IndexedDB is asynchronous, so it cannot be read before first paint. The few values that
 * affect the first frame (theme, language/direction, accent, density, sidebar geometry) are
 * mirrored synchronously into localStorage. IndexedDB stays the source of truth: the stores
 * hydrate from it right after boot and re-write the mirror. The inline script in index.html
 * reads the same key (keep both in sync).
 */
export const BOOT_KEY = 'daftar.boot';

export interface BootState extends Prefs {
  sidebarOpen: boolean;
  sidebarWidth: number;
}

export function readBoot(): Partial<BootState> {
  try {
    const raw = globalThis.localStorage?.getItem(BOOT_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const record = parsed as Record<string, unknown>;
    const out: Partial<BootState> = parsePrefs(record);
    if (typeof record['sidebarOpen'] === 'boolean') out.sidebarOpen = record['sidebarOpen'];
    if (typeof record['sidebarWidth'] === 'number') {
      out.sidebarWidth = clampSidebarWidth(record['sidebarWidth']);
    }
    return out;
  } catch {
    return {};
  }
}

export function writeBoot(patch: Partial<BootState>): void {
  try {
    const next = { ...readBoot(), ...patch };
    globalThis.localStorage?.setItem(BOOT_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode, quota): first paint falls back to defaults.
  }
}
