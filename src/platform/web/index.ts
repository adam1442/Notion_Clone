import type { Platform } from '../types';
import { MemoryFs } from './memoryFs';
import { MemorySearch } from './memorySearch';
import { LocalStorageStore } from './store';
import { WebDialog, WebHttp, WebSystem, WebWindow } from './system';
import { unavailableLsp, unavailableProcess, unavailablePty } from './unavailable';

/** Minimal in-memory platform for `npm run dev` and tests: files and settings work, programs do not run. */
export function createWebPlatform(): Platform {
  const fs = new MemoryFs();
  return {
    fs,
    process: unavailableProcess,
    pty: unavailablePty,
    lsp: unavailableLsp,
    search: new MemorySearch(fs),
    system: new WebSystem(),
    dialog: new WebDialog(),
    window: new WebWindow(),
    http: new WebHttp(),
    store: new LocalStorageStore(),
  };
}
