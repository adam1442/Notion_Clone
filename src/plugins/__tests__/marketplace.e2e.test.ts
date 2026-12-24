import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { resetDynamicLanguagesForTests } from '@/features/editor/languages/languageRegistry';
import { Marketplace } from '../catalog/marketplace';
import { RegistryClient, type RegistryIo, type RegistrySource } from '../catalog/client';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import { PackageError, readKPlugin, sha256Hex } from '../packaging/kplugin';
import { runInstall, type InstallDeps } from '../install/pipeline';
import { indexText, buildRelease } from './catalogFixtures';
import { FakeEnv } from './helpers';

/**
 * End-to-end with a REAL local HTTP server: registry index + package are fetched over HTTP, the registry client caches
 * with ETags, the pipeline downloads/verifies/installs into the real PluginHost, then the second registry file offers
 * 1.0.1 → update → rollback → uninstall. Only the Rust `update_download` command and WebView2 are replaced by `fetch`.
 */
let server: http.Server;
let base = '';
const routes = new Map<string, { body: Uint8Array | string; etag?: string; status?: number }>();
const hits: string[] = [];
let host: PluginHost | undefined;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    hits.push(`${req.method} ${url}`);
    const route = routes.get(url);
    if (!route) {
      res.writeHead(404).end('nope');
      return;
    }
    if (route.etag && req.headers['if-none-match'] === route.etag) {
      res.writeHead(304).end();
      return;
    }
    res.writeHead(route.status ?? 200, route.etag ? { ETag: route.etag } : {}).end(Buffer.from(typeof route.body === 'string' ? new TextEncoder().encode(route.body) : route.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
afterEach(() => {
  host?.dispose();
  host = undefined;
  resetPluginHostForTests();
  resetDynamicLanguagesForTests();
  routes.clear();
  hits.length = 0;
});

async function setup() {
  const env = new FakeEnv();
  host = new PluginHost(env);
  await host.start();
  const files = new Map<string, string>();
  const io: RegistryIo = {
    cacheDir: 'C:/data/plugins/cache',
    allowInsecure: true,
    now: () => Date.now(),
    http: async (o) => {
      const r = await fetch(o.url, { headers: o.headers });
      return { status: r.status, headers: Object.fromEntries(r.headers.entries()), body: await r.text() };
    },
    readText: async (p) => files.get(p) ?? null,
    writeText: async (p, t) => void files.set(p, t),
  };
  const deps: InstallDeps = {
    appVersion: '0.0.20',
    stagingDir: 'C:/data/cache/updates',
    host: host,
    download: async (o) => {
      // Stand-in for the Rust `update_download`: the https package host is mapped to the local server.
      const r = await fetch(o.url.replace('https://packages.test', base), { signal: o.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length > o.maxBytes) throw new Error('response larger than maxBytes');
      await env.fs.writeBytes(o.dest, bytes);
      o.onProgress({ received: bytes.length, total: bytes.length });
      return { size: bytes.length };
    },
    readFile: (p) => env.fs.readBytes(p),
    removeFile: (p) => env.fs.remove(p),
    mkdir: (p) => env.fs.mkdir(p, true),
    inspect: async (b) => {
      try {
        const c = await readKPlugin(b);
        return { manifest: c.manifest, sha256: c.sha256 };
      } catch (e) {
        throw e instanceof PackageError ? new Error(e.message) : e;
      }
    },
    sha256: sha256Hex,
    confirm: async (req) => ({ consent: [...req.version.permissions] }),
  };
  const source: RegistrySource = { id: 'test', name: 'Test registry', url: `${base}/index.json`, enabled: true, trusted: true };
  const market = new Marketplace({
    client: new RegistryClient(io),
    sources: () => [source],
    appVersion: '0.0.20',
    installed: () => host!.list().filter((p) => p.source === 'registry').map((p) => ({ id: p.id, version: p.version, pinned: p.pinned, source: p.source, consent: p.consent })),
    http: async (o) => {
      const r = await fetch(o.url);
      return { status: r.status, headers: {}, body: await r.text() };
    },
    install: (item, version, progress, signal) => runInstall({ plugin: item.plugin, version }, deps, progress, signal),
    now: () => Date.now(),
  });
  return { env, market, source };
}

describe('marketplace end to end (local HTTP server)', () => {
  it('search → install → update (second registry file) → rollback → uninstall', async () => {
    const v1 = await buildRelease({ id: 'samples.hello', displayName: 'Hello Language (sample)' });
    const v101 = await buildRelease({ id: 'samples.hello', displayName: 'Hello Language (sample)', version: '1.0.1' });
    const entry = (rel: typeof v1, latest: string, versions: unknown[]): Record<string, unknown> => ({ ...rel.raw, latest, versions });
    const mkVersion = (rel: typeof v1, file: string): unknown => ({ ...rel.version, url: `https://packages.test/${file}`, publishedAt: '2026-01-01T00:00:00Z' });
    routes.set('/index.json', { body: indexText([entry(v1, '1.0.0', [mkVersion(v1, 'hello-1.0.0.kplugin')])]), etag: '"one"' });
    routes.set('/hello-1.0.0.kplugin', { body: v1.bytes });
    routes.set('/hello-1.0.1.kplugin', { body: v101.bytes });
    const { market } = await setup();

    // search
    const page = await market.search({ text: 'sample', sort: 'relevance', pageSize: 20 }, new AbortController().signal);
    expect(page.entries.map((e) => e.id)).toEqual(['samples.hello']);
    expect(page.categories?.length).toBeGreaterThan(0);

    // install
    const fractions: number[] = [];
    const result = await market.install('samples.hello', '', (p) => fractions.push(p.fraction ?? 0), new AbortController().signal);
    expect(result).toEqual({ id: 'samples.hello', version: '1.0.0' });
    expect(host!.get('samples.hello')).toMatchObject({ version: '1.0.0', source: 'registry', status: 'active' });
    expect(fractions.at(-1)).toBe(1);
    expect(await market.installedUpdates()).toEqual([]);

    // the registry publishes 1.0.1 (the "second registry file")
    routes.set('/index.json', { body: indexText([entry(v101, '1.0.1', [mkVersion(v101, 'hello-1.0.1.kplugin'), mkVersion(v1, 'hello-1.0.0.kplugin')])]), etag: '"two"' });
    const updates = await market.checkForUpdates(true);
    expect(updates.map((u) => [u.id, u.installedVersion, u.latestVersion])).toEqual([['samples.hello', '1.0.0', '1.0.1']]);
    await market.install('samples.hello', '1.0.1', () => undefined, new AbortController().signal);
    expect(host!.get('samples.hello')).toMatchObject({ version: '1.0.1', previousVersion: '1.0.0' });
    expect(await market.checkForUpdates(false)).toEqual([]);

    // rollback + uninstall
    await host!.rollback('samples.hello');
    expect(host!.get('samples.hello')?.version).toBe('1.0.0');
    await host!.uninstall('samples.hello');
    expect(host!.get('samples.hello')).toBeUndefined();
  });

  it('revalidates the index with If-None-Match (304) on a forced refresh', async () => {
    const rel = await buildRelease({ id: 'samples.hello' });
    routes.set('/index.json', { body: indexText([{ ...rel.raw, versions: [{ ...rel.version, url: 'https://packages.test/p.kplugin' }] }]), etag: '"e1"' });
    const { market } = await setup();
    await market.ensureLoaded();
    await market.ensureLoaded(true);
    expect(hits.filter((h) => h === 'GET /index.json')).toHaveLength(2);
    expect(market.status().registries[0]).toMatchObject({ origin: 'network', plugins: 1 });
  });

  it('a package whose bytes changed on the server after publication is rejected, nothing installed', async () => {
    const rel = await buildRelease({ id: 'samples.hello' });
    routes.set('/index.json', { body: indexText([{ ...rel.raw, versions: [{ ...rel.version, url: 'https://packages.test/p.kplugin' }] }]) });
    const evil = rel.bytes.slice();
    evil[evil.length - 30]! ^= 0x55;
    routes.set('/p.kplugin', { body: evil });
    const { market } = await setup();
    await expect(market.install('samples.hello', '', () => undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'hash-mismatch' });
    expect(host!.get('samples.hello')).toBeUndefined();
  });

  it('404 for the package → readable download failure; offline registry → empty list with explanation', async () => {
    const rel = await buildRelease({ id: 'samples.hello' });
    routes.set('/index.json', { body: indexText([{ ...rel.raw, versions: [{ ...rel.version, url: 'https://packages.test/missing.kplugin' }] }]) });
    const { market } = await setup();
    await expect(market.install('samples.hello', '', () => undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'download-failed', message: expect.stringContaining('404') });
    routes.clear();
    const second = (await setup()).market;
    await second.ensureLoaded(true);
    expect(second.status().registries[0]!.error).toBeTruthy();
  });
});
