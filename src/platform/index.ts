import type { Platform } from './types';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

let cached: Promise<Platform> | null = null;

/** Picks the Tauri platform when running inside the desktop shell, otherwise the in-memory web one. */
export function getPlatform(): Promise<Platform> {
  if (!cached) {
    cached =
      typeof window !== 'undefined' && window.__TAURI_INTERNALS__
        ? import('./tauri').then((m) => m.createTauriPlatform())
        : import('./web').then((m) => m.createWebPlatform());
  }
  return cached;
}

export * from './types';
