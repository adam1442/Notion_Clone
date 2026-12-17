import { Emitter } from '@/core/events';
import { simRegistry } from './simRegistry';
import type { DialogService, HttpService, SystemService, WindowService } from '../types';

interface PerfMemory { usedJSHeapSize: number; jsHeapSizeLimit: number }

export class WebSystem implements SystemService {
  readonly capabilities = { nativeFs: false, nativePty: false, nativeLsp: false } as const;

  async info() {
    return { os: 'web' as const, arch: 'wasm', appDataDir: '/appdata', exeDir: '/', portable: false, homeDir: 'C:/Users/demo' };
  }

  async memory() {
    const m = (performance as Performance & { memory?: PerfMemory }).memory;
    const used = m?.usedJSHeapSize ?? 0;
    const limit = m?.jsHeapSizeLimit ?? 0;
    // childBytes: simulated child processes (see simRegistry) keyed by PID.
    return { appBytes: used, childBytes: simRegistry.sample(), totalBytes: limit, freeBytes: Math.max(0, limit - used) };
  }

  async env(): Promise<Record<string, string>> {
    return {};
  }

  async openExternal(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async revealInOsExplorer(): Promise<void> {}
}

/** The web demo has no native pickers; `prompt` keeps the flows testable. */
export class WebDialog implements DialogService {
  async pickFolder(o?: { title?: string }): Promise<string | null> {
    return window.prompt(o?.title ?? 'Folder path', 'C:/Demo/SampleSolution');
  }
  async pickFile(o?: { title?: string }): Promise<string | null> {
    return window.prompt(o?.title ?? 'File path');
  }
  async saveAs(o?: { defaultPath?: string }): Promise<string | null> {
    return window.prompt('Save as', o?.defaultPath ?? '');
  }
}

export class WebWindow implements WindowService {
  private readonly changed = new Emitter<boolean>();
  async minimize(): Promise<void> {}
  async toggleMaximize(): Promise<void> {}
  async close(): Promise<void> {}
  async isMaximized(): Promise<boolean> {
    return false;
  }
  onMaximizedChange(cb: (m: boolean) => void) {
    return this.changed.event(cb);
  }
  async setTitle(t: string): Promise<void> {
    document.title = t;
  }
}

export class WebHttp implements HttpService {
  async request(o: { url: string; method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }) {
    const ctl = new AbortController();
    const timer = o.timeoutMs ? setTimeout(() => ctl.abort(), o.timeoutMs) : null;
    try {
      const res = await fetch(o.url, { method: o.method ?? 'GET', headers: o.headers, body: o.body, signal: ctl.signal });
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => (headers[k] = v));
      return { status: res.status, headers, body: await res.text() };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
