import type { CatalogEntry, CatalogPage, CatalogQuery, PluginCatalogSource, Progress, UpdateInfo } from '../catalog';

/** In-memory marketplace used by the tests only (never shipped). */
export interface FakeSourceOptions {
  total?: number;
  pageSize?: number;
  failWith?: Error | null;
  updates?: UpdateInfo[];
  installDelayMs?: number;
}

export function createFakeSource(options: FakeSourceOptions = {}) {
  const total = options.total ?? 75;
  const categories = ['Languages', 'Themes', 'Linters'];
  const entries: CatalogEntry[] = Array.from({ length: total }, (_, i) => ({
    id: `fake.plugin${String(i).padStart(3, '0')}`,
    name: `Fake Plugin ${String(i).padStart(3, '0')}`,
    publisher: i % 2 === 0 ? 'Fake Corp' : 'Other Inc',
    version: '1.0.0',
    description: `Description ${i}`,
    categories: [categories[i % categories.length]],
    updatedAt: 1_000 + i,
  }));
  const state = { failWith: options.failWith ?? null, searches: [] as CatalogQuery[], installs: [] as string[] };

  const source: PluginCatalogSource = {
    id: 'fake',
    title: 'Fake marketplace',
    async search(q: CatalogQuery, signal: AbortSignal): Promise<CatalogPage> {
      state.searches.push(q);
      if (state.failWith) throw state.failWith;
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      let list = entries.filter((e) => (q.category ? e.categories.includes(q.category) : true) && `${e.name} ${e.description}`.toLowerCase().includes(q.text.toLowerCase()));
      if (q.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
      if (q.sort === 'updated') list = [...list].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
      const size = options.pageSize ?? q.pageSize;
      const start = q.cursor ? Number(q.cursor) : 0;
      const page = list.slice(start, start + size);
      return {
        entries: page,
        nextCursor: start + size < list.length ? String(start + size) : undefined,
        total: list.length,
        categories: categories.map((name) => ({ name, count: entries.filter((e) => e.categories.includes(name)).length })),
      };
    },
    async details(id) {
      const e = entries.find((x) => x.id === id);
      if (!e) throw new Error('not found');
      return { ...e, versions: [e.version] };
    },
    installedUpdates: options.updates ? async () => options.updates ?? [] : undefined,
    install(id: string, version: string, progress: (p: Progress) => void, signal: AbortSignal) {
      state.installs.push(id);
      return new Promise((resolve, reject) => {
        progress({ fraction: 0.5, message: 'Downloading' });
        const timer = setTimeout(() => resolve({ id, version }), options.installDelayMs ?? 20);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    },
  };
  return { source, state, entries };
}
