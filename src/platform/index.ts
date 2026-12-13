import type { PlatformService } from './types';
import { webPlatform } from './webPlatform';

declare const __DAFTAR_TAURI__: boolean;

const isTauriRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// The compile-time flag lets the ordinary PWA build eliminate every native import.
export const platform: PlatformService =
  __DAFTAR_TAURI__ && isTauriRuntime
    ? (await import('./tauriPlatform')).tauriPlatform
    : webPlatform;
