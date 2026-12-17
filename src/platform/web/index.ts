import type { Platform } from '../types';
import { DemoLspHost } from './demoLsp';
import { FakeProcess } from './fakeProcess';
import { SimulatedShell } from './simulatedShell';
import { MemoryFs } from './memoryFs';
import { MemorySearch } from './memorySearch';
import { LocalStorageStore } from './store';
import { WebDialog, WebHttp, WebSystem, WebWindow } from './system';

export function createWebPlatform(): Platform {
  const fs = new MemoryFs();
  return {
    fs,
    process: new FakeProcess(fs),
    pty: new SimulatedShell(fs),
    lsp: new DemoLspHost(),
    search: new MemorySearch(fs),
    system: new WebSystem(),
    dialog: new WebDialog(),
    window: new WebWindow(),
    http: new WebHttp(),
    store: new LocalStorageStore(),
  };
}
