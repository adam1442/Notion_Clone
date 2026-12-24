import { describe, expect, it } from 'vitest';
import { CACHE_TTL_MS, DEFAULT_REGISTRY_URL, fnv1a, isLocalRegistryUrl, localIndexPath, mergeRegistries, RegistryClient, resolveRegistrySources, splitCatalogKey, type HttpReply, type LoadedRegistry, type RegistryIo, type RegistrySource } from '../catalog/client';
import { indexText, NOW, rawEntry } from './catalogFixtures';

const URL1 = 'https://registry.test/index.json';
const official: RegistrySource = { id: 'official', name: 'Official', url: URL1, enabled: true, trusted: true };

class FakeIo implements RegistryIo {
  files = new Map<string, string>();
  clock = NOW;
  requests: { url: string; headers?: Record<string, string> }[] = [];
  routes = new Map<string, (headers: Record<string, string>) => HttpReply | Promise<HttpReply>>();
  cacheDir = '/data/plugins/cache';
  snapshotText: string | undefined;
  failWrites = false;
  async http(o: { url: string; headers?: Record<string, string> }): Promise<HttpReply> {
    this.requests.push({ url: o.url, headers: o.headers });
    const route = this.routes.get(o.url);
    if (!route) throw new Error('network unreachable');
    return route(o.headers ?? {});
  }
  async readText(path: string): Promise<string | null> {
    return this.files.get(path) ?? null;
  }
  async writeText(path: string, text: string): Promise<void> {
    if (this.failWrites) throw new Error('disk full');
    this.files.set(path, text);
  }
  now(): number {
    return this.clock;
  }
  snapshot = async (): Promise<string> => {
    if (this.snapshotText === undefined) throw new Error('no snapshot');
    return this.snapshotText;
  };
  serve(url: string, body: string, status = 200, headers: Record<string, string> = {}): void {
    this.routes.set(url, () => ({ status, headers, body }));
  }
}

const doc = (...ids: string[]): string => indexText(ids.map((id) => rawEntry({ id, displayName: id })));

describe('RegistryClient (remote)', () => {
  it('fetches, parses and caches with the ETag', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'), 200, { ETag: '"v1"' });
    const r = await new RegistryClient(io).load(official);
    expect(r.origin).toBe('network');
    expect(r.plugins.map((p) => p.id)).toEqual(['a.one']);
    const cached = JSON.parse(io.files.get(`/data/plugins/cache/registry-${fnv1a(URL1)}.json`)!);
    expect(cached.etag).toBe('"v1"');
  });

  it('uses a fresh cache without touching the network', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const client = new RegistryClient(io);
    await client.load(official);
    io.requests.length = 0;
    io.clock += CACHE_TTL_MS - 1000;
    const r = await client.load(official);
    expect(r.origin).toBe('cache');
    expect(io.requests).toHaveLength(0);
  });

  it('revalidates a stale cache with If-None-Match and honours 304', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'), 200, { etag: '"v1"' });
    const client = new RegistryClient(io);
    await client.load(official);
    io.clock += CACHE_TTL_MS + 1;
    io.routes.set(URL1, (h) => (h['If-None-Match'] === '"v1"' ? { status: 304, headers: {}, body: '' } : { status: 500, headers: {}, body: '' }));
    const r = await client.load(official);
    expect(r.origin).toBe('network');
    expect(r.plugins).toHaveLength(1);
    expect(r.fetchedAt).toBe(io.clock);
  });

  it('replaces the cache when the server has a new index', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const client = new RegistryClient(io);
    await client.load(official);
    io.clock += CACHE_TTL_MS + 1;
    io.serve(URL1, doc('a.one', 'a.two'));
    expect((await client.load(official)).plugins).toHaveLength(2);
  });

  it('offline with a cache → stale-cache with an explanation', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const client = new RegistryClient(io);
    await client.load(official);
    io.clock += CACHE_TTL_MS * 2;
    io.routes.clear();
    const r = await client.load(official);
    expect(r.origin).toBe('stale-cache');
    expect(r.plugins).toHaveLength(1);
    expect(r.error).toMatch(/unreachable/);
  });

  it('offline without a cache → bundled snapshot for the trusted registry only', async () => {
    const io = new FakeIo();
    io.snapshotText = doc('snap.plugin');
    const r = await new RegistryClient(io).load(official);
    expect(r.origin).toBe('snapshot');
    expect(r.plugins.map((p) => p.id)).toEqual(['snap.plugin']);
    expect(r.error).toMatch(/bundled/);
    const other = await new RegistryClient(io).load({ ...official, id: 'other', trusted: false });
    expect(other.plugins).toEqual([]);
    expect(other.error).toBeTruthy();
  });

  it.each([
    ['404', 404, 'Not found'],
    ['500', 500, 'oops'],
  ])('HTTP %s is a failure, never parsed', async (_n, status, body) => {
    const io = new FakeIo();
    io.serve(URL1, body, status);
    io.snapshotText = doc('snap.plugin');
    const r = await new RegistryClient(io).load(official);
    expect(r.origin).toBe('snapshot');
  });

  it('HTML instead of JSON is rejected and does not poison the cache', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const client = new RegistryClient(io);
    await client.load(official);
    io.clock += CACHE_TTL_MS + 1;
    io.serve(URL1, '<html>Sign in to the hotel wifi</html>');
    const r = await client.load(official);
    expect(r.origin).toBe('stale-cache');
    expect(r.plugins.map((p) => p.id)).toEqual(['a.one']);
    expect(Array.from(io.files.values()).join('')).not.toContain('hotel wifi');
  });

  it('a body above 8 MB is rejected', async () => {
    const io = new FakeIo();
    io.serve(URL1, ' '.repeat(8 * 1024 * 1024 + 10) + doc());
    const r = await new RegistryClient(io).load({ ...official, trusted: false });
    expect(r.error).toMatch(/8 MB/);
  });

  it('backs off exponentially after failures; force bypasses it', async () => {
    const io = new FakeIo();
    const client = new RegistryClient(io);
    const src = { ...official, trusted: false };
    await client.load(src);
    expect(io.requests).toHaveLength(1);
    await client.load(src); // inside the 30 s back-off window
    expect(io.requests).toHaveLength(1);
    io.clock += 31_000;
    await client.load(src);
    expect(io.requests).toHaveLength(2);
    io.clock += 31_000; // second failure doubled the window to 60 s
    await client.load(src);
    expect(io.requests).toHaveLength(2);
    await client.load(src, { force: true });
    expect(io.requests).toHaveLength(3);
  });

  it('a success clears the back-off', async () => {
    const io = new FakeIo();
    const client = new RegistryClient(io);
    await client.load(official);
    io.clock += 31_000;
    io.serve(URL1, doc('a.one'));
    expect((await client.load(official)).origin).toBe('network');
    io.clock += CACHE_TTL_MS + 1;
    io.routes.clear();
    await client.load(official);
    io.clock += 31_000;
    expect(io.requests.length).toBeGreaterThan(2);
  });

  it('treats a cache from the future (clock set back) as stale', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const client = new RegistryClient(io);
    await client.load(official);
    io.requests.length = 0;
    io.clock -= 24 * 60 * 60 * 1000;
    const r = await client.load(official);
    expect(io.requests).toHaveLength(1);
    expect(r.origin).toBe('network');
  });

  it('ignores a corrupt cache file and a failing cache write', async () => {
    const io = new FakeIo();
    io.files.set(`/data/plugins/cache/registry-${fnv1a(URL1)}.json`, '{{{{');
    io.serve(URL1, doc('a.one'));
    io.failWrites = true;
    const r = await new RegistryClient(io).load(official);
    expect(r.origin).toBe('network');
    expect(r.plugins).toHaveLength(1);
  });

  it('refuses non-https registry URLs', async () => {
    const io = new FakeIo();
    io.serve('http://x.test/index.json', doc('a.one'));
    const r = await new RegistryClient(io).load({ id: 'x', name: 'X', url: 'http://x.test/index.json', enabled: true });
    expect(r.plugins).toEqual([]);
    expect(r.error).toMatch(/https/);
  });

  it('merges shards, skipping broken and duplicate ones', async () => {
    const io = new FakeIo();
    io.serve(URL1, indexText([rawEntry({ id: 'a.one', displayName: 'One' })], { indexes: ['shard1.json', 'shard2.json', 'shard3.json'] }));
    io.serve('https://registry.test/shard1.json', doc('b.two', 'a.one'));
    io.serve('https://registry.test/shard2.json', 'garbage');
    // shard3 is unreachable
    const r = await new RegistryClient(io).load(official);
    expect(r.plugins.map((p) => p.id)).toEqual(['a.one', 'b.two']);
    expect(r.warnings.join('\n')).toMatch(/shard2/);
    expect(r.warnings.join('\n')).toMatch(/shard3/);
    expect(r.warnings.join('\n')).toMatch(/earlier shard/);
  });

  it('loadAll skips disabled registries', async () => {
    const io = new FakeIo();
    io.serve(URL1, doc('a.one'));
    const all = await new RegistryClient(io).loadAll([official, { ...official, id: 'off', enabled: false }]);
    expect(all).toHaveLength(1);
  });
});

describe('RegistryClient (local folder)', () => {
  const local: RegistrySource = { id: 'company', name: 'Company', url: 'D:\\registry', enabled: true };
  it('reads index.json from a folder and accepts relative package paths', async () => {
    const io = new FakeIo();
    io.files.set('D:/registry/index.json', indexText([rawEntry({}, { url: 'pkgs/demo.kplugin' })]));
    const r = await new RegistryClient(io).load(local);
    expect(r.origin).toBe('local');
    expect(r.plugins[0]!.versions[0]!.url).toBe('pkgs/demo.kplugin');
  });
  it('reports a missing index', async () => {
    const r = await new RegistryClient(new FakeIo()).load(local);
    expect(r.error).toMatch(/No index\.json/);
  });
  it('recognises local paths', () => {
    expect(isLocalRegistryUrl('D:\\x')).toBe(true);
    expect(isLocalRegistryUrl('/opt/reg')).toBe(true);
    expect(isLocalRegistryUrl('https://a.test/i.json')).toBe(false);
    expect(localIndexPath('D:\\reg\\second.json')).toBe('D:/reg/second.json');
    expect(localIndexPath('D:\\reg')).toBe('D:/reg/index.json');
  });
});

describe('registry settings', () => {
  it('default registry first and trusted', () => {
    const s = resolveRegistrySources(undefined, undefined);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ id: 'official', url: DEFAULT_REGISTRY_URL, trusted: true, enabled: true });
  });
  it('adds user registries, dedupes ids and URLs, ignores junk', () => {
    const s = resolveRegistrySources(
      [{ id: 'mine', name: 'Mine', url: 'https://m.test/i.json' }, { id: 'mine', url: 'https://other.test/i.json' }, { id: 'Bad Id', url: 'x' }, null, 5, { id: 'dup', url: 'https://m.test/i.json' }],
      ['https://extra.test/i.json', 'https://extra.test/i.json', '', 7, 'D:\\local-registry'],
    );
    expect(s.map((x) => x.id)).toEqual(['official', 'mine', `custom-${fnv1a('https://extra.test/i.json')}`, `custom-${fnv1a('D:\\local-registry')}`]);
    expect(s.every((x) => (x.id === 'official') === (x.trusted === true))).toBe(true);
  });
  it('lets the user repoint or disable the default registry, but never adds trust elsewhere', () => {
    const s = resolveRegistrySources([{ id: 'official', url: 'D:\\dev-registry', enabled: false }], []);
    expect(s[0]).toMatchObject({ url: 'D:\\dev-registry', enabled: false, trusted: true });
  });
});

describe('merging registries', () => {
  const load = (source: RegistrySource, ids: string[], verified = false): LoadedRegistry => ({
    source,
    origin: 'network',
    warnings: [],
    generatedAt: 0,
    fetchedAt: 0,
    plugins: ids.map((id) => ({ ...(JSON.parse(JSON.stringify({})) as object), id, displayName: id, publisher: { name: 'P', id: 'p', verified }, description: '', categories: [], keywords: [], latest: '1.0.0', versions: [], preview: false, recommendations: { fileExtensions: [], fileNames: [] } })),
  });
  it('never overrides: the same id from two registries yields two items with badges', () => {
    const items = mergeRegistries([load(official, ['a.one', 'a.two']), load({ id: 'mine', name: 'Mine', url: 'x', enabled: true }, ['a.one'])]);
    expect(items.map((i) => i.key)).toEqual(['a.one', 'a.two', 'a.one@mine']);
    expect(items.filter((i) => i.collision).map((i) => i.key)).toEqual(['a.one', 'a.one@mine']);
  });
  it('“verified” only counts in a trusted registry', () => {
    const items = mergeRegistries([load(official, ['a.one'], true), load({ id: 'mine', name: 'Mine', url: 'x', enabled: true }, ['b.two'], true)]);
    expect(items.map((i) => i.verified)).toEqual([true, false]);
  });
  it('splits catalog keys', () => {
    expect(splitCatalogKey('a.one')).toEqual({ id: 'a.one' });
    expect(splitCatalogKey('a.one@mine')).toEqual({ id: 'a.one', registryId: 'mine' });
  });
});
