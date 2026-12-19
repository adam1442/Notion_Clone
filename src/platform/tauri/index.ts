import type { Platform } from '../types';
import { TauriDialog } from './dialog';
import { TauriFs } from './fs';
import { TauriHttp } from './http';
import { TauriLspHost } from './lsp';
import { TauriProcess } from './process';
import { TauriPty } from './pty';
import { TauriSearch } from './search';
import { TauriStore } from './store';
import { TauriSystem } from './system';
import { TauriUpdater } from './updater';
import { TauriWindow } from './window';

/**
 * Desktop platform (selected by `getPlatform()` only when `window.__TAURI_INTERNALS__` exists).
 * Every service is native: fs, process, pty (ConPTY), lsp (host + provisioning), search, store, system,
 * http, dialog, window. The in-memory web platform is NOT constructed here (browser preview only).
 */
export function createTauriPlatform(): Platform {
  const pty = new TauriPty();
  const lsp = new TauriLspHost();
  const search = new TauriSearch();
  // Window reload / close: every long-lived native resource owned by this page is released.
  window.addEventListener('pagehide', () => {
    void pty.disposeAll();
    void lsp.disposeAll();
    void search.disposeAll();
  });
  return {
    fs: new TauriFs(),
    process: new TauriProcess(),
    store: new TauriStore(),
    system: new TauriSystem(),
    http: new TauriHttp(),
    dialog: new TauriDialog(),
    window: new TauriWindow(),
    pty,
    lsp,
    search,
    updater: new TauriUpdater(),
  };
}
