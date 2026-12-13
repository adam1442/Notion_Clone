import { describe, expect, it } from 'vitest';
import { fixtureText, loadFixtureDir } from '@/test/fixtures';
import type { DatabaseMeta } from '../model/database';
import type { Asset, Page } from '../model/types';
import {
  base64ToBytes,
  buildDaftarFile,
  bytesToBase64,
  isDatabaseMeta,
  parseDaftarFile,
  planMerge,
  remapBundle,
  repairTree,
  type Bundle,
} from './bundle';
import { detectDelimiter, distinctValues, inferColumns, parseCsv, toCsv, toIsoDate } from './csv';
import { buildCsvDatabase, csvPreview, planFileImport, type ImportContext } from './importer';
import {
  cellText,
  databaseToCsv,
  databaseToMarkdownTable,
  docToMarkdown,
  exportPagesToFiles,
  safeFileName,
} from './mdExport';
import { sanitizeDoc, stripTags } from './sanitize';

let counter = 0;
const makeId = (): string => `id${(counter += 1)}`;
const ctx = (): ImportContext => ({
  now: 1_700_000_000_000,
  makeId,
  rootAfter: null,
  names: { imported: 'Imported', untitled: 'Untitled', defaultView: 'Table' },
});

const page = (id: string, extra: Partial<Page> = {}): Page => ({
  id,
  parentId: null,
  kind: 'page',
  title: id,
  icon: null,
  cover: null,
  order: 'a0',
  content: null,
  props: {},
  isFavorite: false,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

describe('csv', () => {
  it('parses quotes, escaped quotes, embedded newlines and CRLF', () => {
    const csv = 'a,b\r\n"x, y","he said ""hi"""\r\n"multi\r\nline",z\r\n';
    expect(parseCsv(csv)).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
      ['multi\r\nline', 'z'],
    ]);
  });
  it('detects the delimiter and strips a BOM', () => {
    const text = fixtureText('csv/people.csv');
    expect(detectDelimiter(text)).toBe(';');
    expect(parseCsv(text)[0]?.[0]).toBe('نام');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('single')).toBe(',');
  });
  it('round-trips through toCsv', () => {
    const rows = [
      ['a', 'b,c'],
      ['"q"', ' pad'],
      ['line\nbreak', ''],
    ];
    expect(parseCsv(toCsv(rows), ',')).toEqual(rows);
  });
  it('infers column types', () => {
    const preview = csvPreview(fixtureText('csv/people.csv'));
    expect(preview?.columns.map((c) => c.type)).toEqual([
      'title',
      'number',
      'select',
      'checkbox',
      'date',
      'url',
    ]);
    expect(preview?.columns[2]?.options).toEqual(['تهران', 'شیراز']);
    expect(csvPreview('')).toBeNull();
  });
  it('infers multi-select, text and the title column by name', () => {
    const rows = [
      ['1', 'a, b'],
      ['2', 'a'],
      ['3', 'b, a'],
      ['4', 'a'],
    ];
    const cols = inferColumns(['id', 'tags'], rows);
    expect(cols[1]?.type).toBe('multiSelect');
    expect(
      inferColumns(
        ['x', 'Name'],
        [
          ['1', 'long unique one'],
          ['2', 'long unique two'],
        ],
      )[1]?.type,
    ).toBe('title');
    expect(inferColumns(['a'], [])[0]?.type).toBe('title');
    expect(
      inferColumns(
        ['t', 'free'],
        [
          ['t', 'alpha beta gamma'],
          ['u', 'delta epsilon'],
        ],
      )[1]?.type,
    ).toBe('text');
  });
  it('normalises dates and lists distinct values', () => {
    expect(toIsoDate('2024/3/5')).toBe('2024-03-05');
    expect(toIsoDate('2024-03-05 9:30')).toBe('2024-03-05T09:30');
    expect(toIsoDate('2024-13-01')).toBeNull();
    expect(toIsoDate('nope')).toBeNull();
    expect(distinctValues([['a, b'], ['b'], ['']], 0, true)).toEqual(['a', 'b']);
    expect(distinctValues([['a, b']], 0, false)).toEqual(['a, b']);
  });
});

describe('buildCsvDatabase', () => {
  it('creates typed properties, option ids and row pages', () => {
    const preview = csvPreview(fixtureText('csv/people.csv'));
    if (!preview) throw new Error('fixture');
    const { bundle, dropped } = buildCsvDatabase(preview, preview.columns, {
      title: 'People',
      parentId: null,
      order: 'a0',
      now: 5,
      makeId,
      viewName: 'Table',
      untitled: 'Untitled',
    });
    expect(dropped).toBe(0);
    const meta = bundle.databases[0] as DatabaseMeta;
    expect(meta.properties.filter((p) => p.type === 'title')).toHaveLength(1);
    expect(bundle.pages[0]?.kind).toBe('database');
    expect(bundle.pages).toHaveLength(7);
    const row = bundle.pages[1] as Page;
    expect(row.title).toBe('علی');
    const age = meta.properties.find((p) => p.name === 'سن');
    expect(row.props[age?.id ?? '']).toBe(30);
    const city = meta.properties.find((p) => p.name === 'شهر');
    expect(city?.options?.map((o) => o.name)).toEqual(['تهران', 'شیراز']);
    expect(row.props[city?.id ?? '']).toBe(city?.options?.[0]?.id);
    const date = meta.properties.find((p) => p.name === 'تاریخ');
    expect(row.props[date?.id ?? '']).toEqual({ start: '2024-03-05' });
    expect(isDatabaseMeta(meta)).toBe(true);
  });
  it('lets the user override types and counts unconvertible cells', () => {
    const preview = csvPreview('Name,N\nA,1\nB,x\n');
    if (!preview) throw new Error('fixture');
    const forced = preview.columns.map((c, i) => (i === 1 ? { ...c, type: 'number' as const } : c));
    const { dropped, bundle } = buildCsvDatabase(preview, forced, {
      title: 'T',
      parentId: null,
      order: 'a0',
      now: 1,
      makeId,
      viewName: 'V',
      untitled: 'U',
    });
    expect(dropped).toBe(1);
    expect(bundle.pages).toHaveLength(3);
  });
});

describe('Markdown import', () => {
  const result = planFileImport(loadFixtureDir('markdown'), ctx());
  const welcome = result.bundle.pages.find((p) => p.title === 'خوش آمدید Welcome');
  const json = JSON.stringify(welcome?.content);

  it('creates one page per file under an "Imported" wrapper', () => {
    expect(result.source).toBe('markdown');
    expect(result.bundle.pages.map((p) => p.title).sort()).toEqual(
      ['Imported', 'Other page', 'خوش آمدید Welcome'].sort(),
    );
    const wrapper = result.bundle.pages.find((p) => p.title === 'Imported');
    expect(result.bundle.pages.filter((p) => p.parentId === wrapper?.id)).toHaveLength(2);
  });
  it('maps headings, lists, tasks, code, quotes, tables and marks', () => {
    for (const type of [
      'bulletList',
      'orderedList',
      'taskList',
      'codeBlock',
      'blockquote',
      'table',
    ]) {
      expect(json).toContain(`"type":"${type}"`);
    }
    expect(json).toContain('"type":"bold"');
    expect(json).toContain('"type":"strike"');
    expect(json).toContain('"language":"ts"');
  });
  it('imports referenced images as assets and reports missing ones', () => {
    expect(result.bundle.assets).toHaveLength(1);
    expect(result.bundle.assets[0]?.type).toBe('image/png');
    expect(json).toContain(result.bundle.assets[0]?.id ?? 'x');
    expect(result.report.some((r) => r.code === 'imageMissing')).toBe(true);
  });
  it('turns links between files into page mentions and reports dangling ones', () => {
    const other = result.bundle.pages.find((p) => p.title === 'Other page');
    expect(json).toContain('"type":"pageMention"');
    expect(json).toContain(other?.id ?? 'x');
    expect(result.report.some((r) => r.code === 'linkUnresolved' && r.detail === 'Ghost.md')).toBe(
      true,
    );
  });
  it('strips raw HTML and unsafe URLs', () => {
    expect(json).not.toContain('<div');
    expect(json).not.toContain('javascript:');
    expect(result.report.some((r) => r.code === 'htmlStripped')).toBe(true);
  });
  it('does not wrap a single file', () => {
    const one = planFileImport(
      [{ path: 'Solo.md', data: new TextEncoder().encode('# Solo\n\nhi') }],
      ctx(),
    );
    expect(one.bundle.pages).toHaveLength(1);
    expect(one.bundle.pages[0]?.parentId).toBeNull();
    expect(planFileImport([], ctx()).bundle.pages).toHaveLength(0);
  });
  it('uses the injected sanitiser for HTML', () => {
    const files = [{ path: 'a.md', data: new TextEncoder().encode('# A\n\n<b>x</b>\n') }];
    const seen: string[] = [];
    planFileImport(files, { ...ctx(), stripHtml: (h) => (seen.push(h), 'clean') });
    expect(seen).toEqual(['<b>x</b>']);
  });
});

describe('Notion export import', () => {
  const result = planFileImport(loadFixtureDir('notion'), ctx());
  const byTitle = (title: string): Page | undefined =>
    result.bundle.pages.find((p) => p.title === title);

  it('detects Notion, strips id suffixes and nests sub-pages', () => {
    expect(result.source).toBe('notion');
    const roadmap = byTitle('Roadmap');
    expect(roadmap).toBeDefined();
    expect(byTitle('Sub page')?.parentId).toBe(roadmap?.id);
    expect(result.bundle.pages.some((p) => /[0-9a-f]{32}/.test(p.title))).toBe(false);
  });
  it('turns the CSV into a database whose rows take their bodies from the folder', () => {
    const db = byTitle('Tasks');
    expect(db?.kind).toBe('database');
    expect(result.databaseCount).toBe(1);
    const rows = result.bundle.pages.filter((p) => p.parentId === db?.id);
    expect(rows.map((r) => r.title)).toContain('Write docs');
    expect(rows.map((r) => r.title)).toContain('Extra row');
    expect(JSON.stringify(rows.find((r) => r.title === 'Write docs')?.content)).toContain(
      'Body of the row',
    );
    expect(rows.filter((r) => r.title === 'Write docs')).toHaveLength(1);
  });
  it('converts <aside> into a callout and reports lossy items', () => {
    expect(JSON.stringify(byTitle('Roadmap')?.content)).toContain('"type":"callout"');
    expect(JSON.stringify(byTitle('Roadmap')?.content)).toContain('💡');
    const codes = result.report.map((r) => r.code);
    expect(codes).toContain('csvDuplicateSkipped');
    expect(codes).toContain('unsupportedFile');
    expect(codes).toContain('notionLinksInCsv');
  });
  it('places every page under a reachable parent', () => {
    expect(repairTree(result.bundle.pages)).toEqual(result.bundle.pages);
  });
});

describe('CSV file import', () => {
  it('imports a CSV as a database', () => {
    const files = [
      { path: 'people.csv', data: new TextEncoder().encode(fixtureText('csv/people.csv')) },
    ];
    const r = planFileImport(files, ctx());
    expect(r.source).toBe('csv');
    expect(r.databaseCount).toBe(1);
    expect(planFileImport([{ path: 'e.csv', data: new Uint8Array() }], ctx()).report[0]?.code).toBe(
      'emptyCsv',
    );
  });
});

describe('.daftar.json', () => {
  it('parses the fixture, sanitising links and repairing orphans', () => {
    const r = parseDaftarFile(fixtureText('daftar/minimal.daftar.json'));
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.removedUrls).toBe(1);
    expect(JSON.stringify(r.bundle.pages[0]?.content)).not.toContain('javascript:');
    expect(r.bundle.pages.find((p) => p.id === 'orphan')?.parentId).toBeNull();
    expect(r.bundle.pages.find((p) => p.id === 'p2')?.parentId).toBe('p1');
  });
  it('rejects invalid files as a whole with a reason', () => {
    expect(parseDaftarFile('{nope')).toMatchObject({
      ok: false,
      issues: [{ code: 'invalidJson' }],
    });
    expect(parseDaftarFile(fixtureText('daftar/not-daftar.json'))).toMatchObject({
      ok: false,
      issues: [{ code: 'notDaftar' }],
    });
    expect(parseDaftarFile(fixtureText('daftar/newer-version.daftar.json'))).toMatchObject({
      ok: false,
      issues: [{ code: 'newerVersion' }],
    });
    expect(parseDaftarFile(fixtureText('daftar/bad-page.daftar.json'))).toMatchObject({
      ok: false,
      issues: [{ code: 'invalidPage' }],
    });
    expect(parseDaftarFile('{"format":"daftar","version":1}')).toMatchObject({ ok: false });
  });
  it('rejects duplicate ids, bad databases and unsafe assets', () => {
    const p = page('a');
    const env = (extra: object): string =>
      JSON.stringify({
        format: 'daftar',
        version: 1,
        exportedAt: 1,
        pages: [p],
        databases: [],
        assets: [],
        ...extra,
      });
    expect(parseDaftarFile(env({ pages: [p, p] }))).toMatchObject({
      ok: false,
      issues: [{ code: 'duplicateId' }],
    });
    expect(parseDaftarFile(env({ databases: [{ pageId: 'a' }] }))).toMatchObject({
      ok: false,
      issues: [{ code: 'invalidDatabase' }],
    });
    const asset = {
      id: 'x',
      pageId: 'a',
      name: 'e.svg',
      type: 'image/svg+xml',
      size: 1,
      createdAt: 1,
      data: 'AA==',
    };
    expect(parseDaftarFile(env({ assets: [asset] }))).toMatchObject({
      ok: false,
      issues: [{ code: 'unsafeAsset' }],
    });
    expect(
      parseDaftarFile(env({ assets: [{ ...asset, type: 'image/png', data: '***' }] })),
    ).toMatchObject({ ok: false, issues: [{ code: 'invalidAsset' }] });
  });
  it('round-trips pages, databases and assets (base64)', async () => {
    const bytes = new Uint8Array([1, 2, 3, 250, 255]);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    const asset: Asset = {
      id: 'as1',
      pageId: 'a',
      name: 'p.png',
      type: 'image/png',
      size: 5,
      createdAt: 1,
      blob: new Blob([bytes], { type: 'image/png' }),
    };
    const bundle: Bundle = {
      pages: [page('a', { cover: 'asset:as1' })],
      databases: [],
      assets: [asset],
    };
    const file = await buildDaftarFile({
      ...bundle,
      now: 9,
      appVersion: '1.0.0',
      prefs: { language: 'fa' },
    });
    const parsed = parseDaftarFile(JSON.stringify(file));
    if (!parsed.ok) throw new Error('parse');
    expect(parsed.bundle.pages).toEqual(bundle.pages);
    expect(parsed.prefs).toEqual({ language: 'fa' });
    expect(parsed.bundle.assets[0]?.size).toBe(5);
    expect(parsed.bundle.assets[0]?.type).toBe('image/png');
  });
});

describe('remap and merge', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'pageMention', attrs: { pageId: 'b', label: 'B' } }] },
      { type: 'image', attrs: { assetId: 'as1' } },
      { type: 'databaseBlock', attrs: { databaseId: 'd' } },
    ],
  };
  const asset: Asset = {
    id: 'as1',
    pageId: 'a',
    name: 'n',
    type: 'image/png',
    size: 1,
    createdAt: 1,
    blob: new Blob(['x']),
  };
  const bundle: Bundle = {
    pages: [
      page('a', { content: doc, cover: 'asset:as1' }),
      page('b', { parentId: 'a' }),
      page('d', { kind: 'database' }),
    ],
    databases: [{ pageId: 'd', properties: [], views: [] }],
    assets: [asset],
  };

  it('gives everything a new id and rewrites every reference', () => {
    const out = remapBundle(bundle, makeId, 'wrapper');
    const ids = new Set(out.pages.map((p) => p.id));
    expect(ids.size).toBe(3);
    expect(out.pages.some((p) => ['a', 'b', 'd'].includes(p.id))).toBe(false);
    const a = out.pages[0] as Page;
    const b = out.pages[1] as Page;
    expect(a.parentId).toBe('wrapper');
    expect(b.parentId).toBe(a.id);
    const text = JSON.stringify(a.content);
    expect(text).toContain(`"pageId":"${b.id}"`);
    expect(text).toContain(`"assetId":"${out.assets[0]?.id}"`);
    expect(text).toContain(`"databaseId":"${out.pages[2]?.id}"`);
    expect(a.cover).toBe(`asset:${out.assets[0]?.id}`);
    expect(out.databases[0]?.pageId).toBe(out.pages[2]?.id);
  });

  it('merge adds new, replaces only newer, skips older and existing assets', () => {
    const existing = new Map([
      ['a', page('a', { updatedAt: 5 })],
      ['b', page('b', { updatedAt: 50 })],
    ]);
    const incoming: Bundle = {
      pages: [
        page('a', { updatedAt: 9 }),
        page('b', { updatedAt: 10 }),
        page('c', { parentId: 'zzz' }),
      ],
      databases: [],
      assets: [asset],
    };
    const plan = planMerge(existing, new Set(['as1']), incoming);
    expect(plan).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(plan.write.pages.map((p) => p.id)).toEqual(['a', 'c']);
    expect(plan.write.pages.find((p) => p.id === 'c')?.parentId).toBeNull();
    expect(plan.write.assets).toHaveLength(0);
  });

  it('repairTree breaks cycles', () => {
    const fixed = repairTree([page('x', { parentId: 'y' }), page('y', { parentId: 'x' })]);
    expect(fixed.every((p) => p.parentId === null)).toBe(true);
  });
});

describe('sanitize', () => {
  it('removes unsafe link and image URLs but keeps the text', () => {
    const { doc, removed } = sanitizeDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'x',
              marks: [{ type: 'link', attrs: { href: 'data:text/html,1' } }],
            },
          ],
        },
        { type: 'image', attrs: { src: 'javascript:1' } },
        { type: 'image', attrs: { src: 'https://ok.dev/a.png' } },
        { type: 'bookmark', attrs: { url: 'file:///etc/passwd' } },
      ],
    });
    const text = JSON.stringify(doc);
    expect(removed).toBe(3);
    expect(text).not.toContain('data:');
    expect(text).not.toContain('javascript');
    expect(text).toContain('https://ok.dev/a.png');
    expect(text).toContain('"text":"x"');
    expect(sanitizeDoc('nope')).toEqual({ doc: null, removed: 0 });
  });
  it('strips tags, scripts and comments', () => {
    expect(stripTags('a<script>x()</script><b>b</b><!-- c -->')).toBe('ab');
  });
});

describe('Markdown export', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'T' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' ' },
          {
            type: 'text',
            text: 'a*b',
            marks: [{ type: 'italic' }, { type: 'link', attrs: { href: 'https://x.dev' } }],
          },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'one' }] },
              {
                type: 'bulletList',
                content: [
                  {
                    type: 'listItem',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'deep' }] }],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'orderedList',
        attrs: { start: 3 },
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
          },
        ],
      },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'done' }] }],
          },
        ],
      },
      {
        type: 'codeBlock',
        attrs: { language: 'js' },
        content: [{ type: 'text', text: 'a ``` b' }],
      },
      {
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'q' }] }],
      },
      {
        type: 'callout',
        attrs: { icon: '💡' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'note' }] }],
      },
      {
        type: 'toggle',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'sum' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'inner' }] },
        ],
      },
      { type: 'horizontalRule' },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'H|1' }] }],
              },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'c' }] }],
              },
            ],
          },
        ],
      },
      { type: 'image', attrs: { assetId: 'as1', alt: 'cat', caption: 'cap' } },
      { type: 'bookmark', attrs: { url: 'https://b.dev', title: 'B' } },
      {
        type: 'paragraph',
        content: [{ type: 'pageMention', attrs: { pageId: 'p', label: 'Other' } }],
      },
    ],
  };
  const md = docToMarkdown(doc, {
    assetPath: (id) => (id === 'as1' ? '../assets/as1-cat.png' : null),
    pageLink: (id) => (id === 'p' ? 'Other.md' : null),
    databaseTable: () => null,
  });
  it('writes every supported block', () => {
    expect(md).toContain('## T');
    expect(md).toContain('**bold**');
    expect(md).toContain('[*a\\*b*](https://x.dev)');
    expect(md).toContain('- one\n  - deep');
    expect(md).toContain('3. x');
    expect(md).toContain('- [x] done');
    expect(md).toContain('````js\na ``` b\n````');
    expect(md).toContain('> q');
    expect(md).toContain('> 💡 note');
    expect(md).toContain('<details>\n<summary>sum</summary>');
    expect(md).toContain('---');
    expect(md).toContain('| H\\|1 |\n| --- |\n| c |');
    expect(md).toContain('![cat](../assets/as1-cat.png)');
    expect(md).toContain('*cap*');
    expect(md).toContain('[B](https://b.dev)');
    expect(md).toContain('[Other](Other.md)');
  });
  it('round-trips basic structure through the importer', () => {
    const files = [
      {
        path: 'Doc.md',
        data: new TextEncoder().encode(
          `# Doc\n\n${md.replace(/<\/?details>|<summary>.*<\/summary>/g, '')}`,
        ),
      },
    ];
    const back = planFileImport(files, ctx());
    const text = JSON.stringify(back.bundle.pages[0]?.content);
    expect(text).toContain('"type":"taskList"');
    expect(text).toContain('"type":"table"');
  });
  it('handles empty input and unknown nodes', () => {
    expect(docToMarkdown(null)).toBe('');
    expect(
      docToMarkdown({
        type: 'doc',
        content: [
          {
            type: 'mystery',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'kept' }] }],
          },
        ],
      }),
    ).toBe('kept');
  });
});

describe('page tree export', () => {
  const db: DatabaseMeta = {
    pageId: 'db',
    views: [],
    properties: [
      { id: 't', name: 'Name', type: 'title' },
      {
        id: 's',
        name: 'Status',
        type: 'status',
        options: [{ id: 'o', name: 'Done', color: 'green' }],
      },
      { id: 'c', name: 'Ok', type: 'checkbox' },
    ],
  };
  const pages = new Map<string, Page>([
    [
      'root',
      page('root', {
        title: 'Root/Title',
        content: {
          type: 'doc',
          content: [
            { type: 'image', attrs: { assetId: 'as1', alt: 'x' } },
            {
              type: 'paragraph',
              content: [{ type: 'pageMention', attrs: { pageId: 'kid', label: 'Kid' } }],
            },
          ],
        },
      }),
    ],
    [
      'kid',
      page('kid', {
        parentId: 'root',
        title: 'Kid',
        content: { type: 'doc', content: [{ type: 'image', attrs: { assetId: 'as1', alt: 'x' } }] },
      }),
    ],
    ['db', page('db', { parentId: 'root', kind: 'database', title: 'Tasks', order: 'a1' })],
    ['r1', page('r1', { parentId: 'db', title: 'Row 1', props: { s: 'o', c: true } })],
    [
      'r2',
      page('r2', {
        parentId: 'db',
        title: 'Row, two',
        order: 'a1',
        content: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }],
        },
      }),
    ],
    ['gone', page('gone', { parentId: 'root', title: 'Trashed', archivedAt: 5 })],
  ]);
  const asset: Asset = {
    id: 'as1',
    pageId: 'kid',
    name: 'cat.png',
    type: 'image/png',
    size: 3,
    createdAt: 1,
    blob: new Blob(['abc']),
  };
  const files = exportPagesToFiles(['root'], {
    pages,
    metas: new Map([['db', db]]),
    assets: new Map([['as1', { asset, bytes: new Uint8Array([1, 2, 3]) }]]),
    untitled: 'Untitled',
  });
  const get = (path: string): string => String(files.find((f) => f.path === path)?.data ?? '');

  it('writes a folder per page with children, sanitised names, CSV for databases and shared assets', () => {
    expect(files.map((f) => f.path).sort()).toEqual([
      'Root Title.md',
      'Root Title/Kid.md',
      'Root Title/Tasks.csv',
      'Root Title/Tasks.md',
      'Root Title/Tasks/Row, two.md',
      'assets/as1-cat.png',
    ]);
    expect(get('Root Title.md')).toContain('![x](assets/as1-cat.png)');
    expect(get('Root Title/Kid.md')).toContain('![x](../assets/as1-cat.png)');
    expect(get('Root Title.md')).toContain('[Kid](Root%20Title/Kid.md)');
    expect(get('Root Title/Tasks.csv')).toBe(
      'Name,Status,Ok\r\nRow 1,Done,true\r\n"Row, two",,false',
    );
    expect(get('Root Title/Tasks.md')).toContain('| Name | Status | Ok |');
    expect(files.some((f) => f.path.includes('Trashed'))).toBe(false);
  });
  it('helpers', () => {
    const taken = new Set<string>();
    expect(safeFileName('a/b', taken, 'U')).toBe('a b');
    expect(safeFileName('a/b', taken, 'U')).toBe('a b (2)');
    expect(safeFileName('  ..', taken, 'U')).toBe('U');
    const meta = db;
    const r = page('r', { title: 'T', props: { c: false } });
    expect(cellText(r, meta.properties[2] as never)).toBe('false');
    expect(databaseToCsv(meta, [r])).toContain('T,,false');
    expect(databaseToMarkdownTable(meta, [r], 0)).toBe(
      '| Name | Status | Ok |\n| --- | --- | --- |',
    );
  });
});
