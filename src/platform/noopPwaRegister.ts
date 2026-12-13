/** Tauri build alias: PWA service workers are intentionally absent in the desktop runtime. */
export function registerSW(_options?: { immediate?: boolean }): () => void {
  void _options;
  return () => undefined;
}
