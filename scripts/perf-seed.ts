/**
 * Generates a stress workspace (2,000 pages + a 50,000-row database) as an importable `.daftar.json`
 * and benchmarks the pure parts that scale with data size: the full-text index (build, query, snapshot,
 * restore), CSV parsing and JSON validation. Run: `npm run perf:seed` (writes perf/perf-seed.daftar.json).
 * Import the file through "Import, export & backups" to profile the UI with the same data.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { parseDaftarFile } from '../src/core/io/bundle';
import { parseCsv, toCsv } from '../src/core/io/csv';
import type { DatabaseMeta } from '../src/core/model/database';
import type { Page } from '../src/core/model/types';
import { SearchEngine, type SearchInput } from '../src/core/search/engine';
import { rowPropsText } from '../src/core/search/extract';
import { generateNKeysBetween } from '../src/core/lib/fractionalIndex';

const PAGES = 2_000;
const ROWS = 50_000;
const WORDS =
  'سلام دنیا پروژه جلسه برنامه هفتگی کتاب مطالعه یادداشت طراحی گزارش هدف تصمیم اقدام بازخورد release roadmap meeting notes design review backlog sprint'.split(
    ' ',
  );
let seed = 42;
const rand = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (): string => WORDS[Math.floor(rand() * WORDS.length)] ?? 'x';
const sentence = (n: number): string => Array.from({ length: n }, pick).join(' ');

const time = <T>(label: string, fn: () => T): { value: T; ms: number } => {
  const start = performance.now();
  const value = fn();
  const ms = performance.now() - start;
  console.log(`${label.padEnd(42)} ${ms.toFixed(1).padStart(9)} ms`);
  return { value, ms };
};

const now = Date.now();
const orderKeys = generateNKeysBetween(null, null, PAGES);
const pages: Page[] = Array.from({ length: PAGES }, (_, i) => ({
  id: `p${i}`,
  parentId: i > 20 && i % 3 === 0 ? `p${Math.floor(i / 20)}` : null,
  kind: 'page',
  title: `${sentence(3)} ${i}`,
  icon: null,
  cover: null,
  order: orderKeys[i] ?? 'a0',
  content: {
    type: 'doc',
    content: Array.from({ length: 12 }, () => ({
      type: 'paragraph',
      content: [{ type: 'text', text: sentence(24) }],
    })),
  },
  props: {},
  isFavorite: false,
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
}));

const meta: DatabaseMeta = {
  pageId: 'db',
  properties: [
    { id: 't', name: 'Name', type: 'title' },
    {
      id: 's',
      name: 'Status',
      type: 'status',
      options: [
        { id: 'o1', name: 'Todo', color: 'gray' },
        { id: 'o2', name: 'Done', color: 'green' },
      ],
    },
    { id: 'n', name: 'Amount', type: 'number' },
  ],
  views: [],
};
const rowKeys = generateNKeysBetween(null, null, ROWS);
const rows: Page[] = Array.from({ length: ROWS }, (_, i) => ({
  ...(pages[0] as Page),
  id: `r${i}`,
  parentId: 'db',
  title: `${sentence(2)} ${i}`,
  content: null,
  order: rowKeys[i] ?? 'a0',
  props: { s: i % 2 === 0 ? 'o1' : 'o2', n: i },
}));
const database: Page = {
  ...(pages[0] as Page),
  id: 'db',
  title: 'Stress database',
  kind: 'database',
  content: null,
  parentId: null,
};

console.log(`Seed: ${PAGES} pages, ${ROWS} database rows\n`);
const file = {
  format: 'daftar',
  version: 1,
  exportedAt: now,
  app: { name: 'Daftar', version: 'perf' },
  pages: [...pages, database, ...rows],
  databases: [meta],
  assets: [],
};
const json = time('JSON.stringify workspace', () => JSON.stringify(file)).value;
mkdirSync('perf', { recursive: true });
writeFileSync('perf/perf-seed.daftar.json', json);
console.log(
  `  file: ${(json.length / 1e6).toFixed(1)} MB (gzip ${(gzipSync(json).length / 1e6).toFixed(1)} MB)\n`,
);

time('parseDaftarFile (zod + guards + sanitise)', () => parseDaftarFile(json));

const inputs: SearchInput[] = [...pages, database, ...rows].map((p) => ({
  id: p.id,
  title: p.title,
  kind: p.kind,
  parentId: p.parentId,
  icon: null,
  archived: false,
  content: p.content,
  propsText: p.parentId === 'db' ? rowPropsText(p, meta) : '',
  stamp: String(p.updatedAt),
}));
const engine = new SearchEngine();
time(`index build (${inputs.length} docs)`, () => inputs.forEach((i) => engine.upsert(i)));
const queries = ['meeting', 'سلام', 'roadmap review', 'طراحی', 'zzzz', '12345'];
const runs = queries.map((q) => time(`search "${q}"`, () => engine.search(q)));
const snapshot = time('snapshot (serialise index)', () => engine.snapshot());
console.log(`  snapshot: ${(snapshot.value.index.length / 1e6).toFixed(1)} MB`);
const restored = new SearchEngine();
time('restore from snapshot (cold start)', () => restored.restore(snapshot.value));
time('incremental update of 1 page', () =>
  engine.upsert({ ...(inputs[0] as SearchInput), title: 'edited title', stamp: 'x' }),
);

const csv = time(`CSV serialise (${ROWS} rows)`, () =>
  toCsv([
    ['Name', 'Status', 'Amount'],
    ...rows.map((r) => [r.title, 'Todo', String(r.props['n'])]),
  ]),
).value;
time(`CSV parse (${ROWS} rows)`, () => parseCsv(csv));

const worst = Math.max(...runs.map((r) => r.ms));
console.log(`\nWorst query: ${worst.toFixed(1)} ms (budget 50 ms)`);
if (worst > 50) process.exitCode = 1;
