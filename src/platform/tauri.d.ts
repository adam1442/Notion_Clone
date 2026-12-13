export {};

declare global {
  const __DAFTAR_TAURI__: boolean;

  interface Window {
    /** Tauri v2 runtime marker, intentionally used only for adapter selection. */
    __TAURI_INTERNALS__?: unknown;
  }
}
