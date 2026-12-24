import { dirname, join } from '@/platform/path';
import type { Platform } from '@/platform/types';
import type { RegistryIo } from '@/plugins/catalog/client';

/** Build-time override for developing the registry (vite `define`-less: read from import.meta.env when present). */
export const REGISTRY_URL_OVERRIDE: string | undefined = (import.meta.env as Record<string, string | undefined>).KEKENIK_REGISTRY_URL || undefined;

/** Production binding of the registry client's side effects: `platform().http` (CORS-free, text), `platform().fs`, bundled snapshot. */
export function createRegistryIo(platform: Platform, appDataDir: string): RegistryIo {
  return {
    cacheDir: join(appDataDir, 'plugins', 'cache'),
    now: () => Date.now(),
    async http(o) {
      const reply = await platform.http.request({ url: o.url, headers: o.headers, timeoutMs: o.timeoutMs });
      return { status: reply.status, headers: reply.headers, body: reply.body };
    },
    async readText(path) {
      const stat = await platform.fs.stat(path);
      if (!stat) return null;
      return new TextDecoder().decode(await platform.fs.readBytes(path));
    },
    async writeText(path, text) {
      await platform.fs.mkdir(dirname(path), true);
      await platform.fs.writeBytes(path, new TextEncoder().encode(text), { atomic: true });
    },
    // Lazy: the snapshot (bundled registry/index.json) is only parsed when the network and the cache both fail.
    snapshot: async () => (await import('../../../../registry/index.json?raw')).default,
  };
}
