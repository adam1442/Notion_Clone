import { newTableView, nextOptionColor } from '../database/defaults';
import type { DocNode } from '../editor/docTypes';
import { markdownToBlocks } from '../editor/markdown';
import { generateNKeysBetween } from '../lib/fractionalIndex';
import type { DatabaseMeta, Property, SelectOption } from '../model/database';
import type { Asset, ID, Page, PropValue } from '../model/types';
import { parseLooseNumber } from '../query/text';
import { normalizeText } from '../search/normalize';
import { ALLOWED_IMAGE_TYPES, EMPTY_BUNDLE, type Bundle } from './bundle';
import {
  distinctValues,
  inferColumns,
  parseCsv,
  toIsoDate,
  type ColumnGuess,
} from './csv';
import { sanitizeDoc, stripTags } from './sanitize';

/**
 * Importers for Markdown files/folders, Notion exports (Markdown + CSV zip) and CSV, all producing a
 * `Bundle` plus a conversion report that lists everything that was lossy. Pure: file bytes in, records out.
 * The caller commits the bundle in ONE Dexie transaction (core/repo/bundleRepo.ts).
 */

export interface VirtualFile {
  /** Path inside the folder/zip, `/`-separated. */
  path: string;
  data: Uint8Array;
}

export type ReportCode =
  | 'htmlStripped'
  | 'imageMissing'
  | 'imageUnsupported'
  | 'linkUnresolved'
  | 'urlRemoved'
  | 'unsupportedFile'
  | 'notionLinksInCsv'
  | 'csvDuplicateSkipped'
  | 'csvCellsDropped'
  | 'emptyCsv';

export interface ReportItem {
  code: ReportCode;
  detail: string;
}

export interface ImportNames {
  imported: string;
  untitled: string;
  defaultView: string;
}

export interface ImportContext {
  now: number;
  makeId: () => ID;
  /** Order key after which new root pages are placed (the last existing root), or null. */
  rootAfter: string | null;
  names: ImportNames;
  /** DOM-based sanitiser injected by the UI layer (DOMPurify); a regex stripper is the safe default. */
  stripHtml?: (html: string) => string;
}

export interface ImportResult {
  bundle: Bundle;
  report: ReportItem[];
  source: 'markdown' | 'notion' | 'csv';
  pageCount: number;
  databaseCount: number;
}

const decoder = new TextDecoder('utf-8');
const text = (file: VirtualFile): string => decoder.decode(file.data);

const NOTION_ID = /\s[0-9a-f]{32}$/i;
const IMAGE_EXT: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
};

const stripNotionId = (segment: string): string => segment.replace(NOTION_ID, '');
const extOf = (path: string): string => /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
const stem = (name: string): string => name.replace(/\.[^./]+$/, '');
const dirname = (key: string): string => (key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '');
const basename = (key: string): string => key.slice(key.lastIndexOf('/') + 1);

/** `a/b/../c` style resolution for relative links. Returns null when the link escapes the root. */
function resolvePath(fromDir: string, href: string): string | null {
  const out = fromDir === '' ? [] : fromDir.split('/');
  for (const part of href.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizeFiles(files: readonly VirtualFile[]): VirtualFile[] {
  const cleaned = files
    .map((f) => ({ ...f, path: f.path.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '') }))
    .filter(
      (f) =>
        f.path !== '' &&
        !f.path.endsWith('/') &&
        !f.path.startsWith('__MACOSX/') &&
        !f.path.split('/').some((part) => part.startsWith('.')),
    );
  // A zip of a single folder: drop the wrapper unless it is itself a page ("X.md" next to "X/").
  const first = cleaned[0]?.path.split('/')[0];
  if (
    first !== undefined &&
    cleaned.every((f) => f.path.includes('/') && f.path.split('/')[0] === first) &&
    !cleaned.some((f) => f.path === `${first}.md`)
  ) {
    return cleaned.map((f) => ({ ...f, path: f.path.slice(first.length + 1) }));
  }
  return cleaned;
}

// ---- table construction from CSV ----

export interface CsvPreview {
  header: string[];
  rows: string[][];
  columns: ColumnGuess[];
}

export function csvPreview(source: string): CsvPreview | null {
  const table = parseCsv(source);
  const [header, ...rows] = table;
  if (!header || header.length === 0 || (header.length === 1 && (header[0] ?? '').trim() === '')) return null;
  return { header, rows, columns: inferColumns(header, rows) };
}

export interface DatabaseInit {
  title: string;
  parentId: ID | null;
  order: string;
  now: number;
  makeId: () => ID;
  viewName: string;
  untitled: string;
}

const TRUE_WORDS = new Set(['true', 'yes', '1', 'بله', '✓', '✔']);

/** Builds the database page, its meta (one Table view) and one row page per CSV record. */
export function buildCsvDatabase(
  preview: CsvPreview,
  columns: readonly ColumnGuess[],
  init: DatabaseInit,
): { bundle: Bundle; dropped: number; rowIds: ID[] } {
  const dbId = init.makeId();
  let dropped = 0;
  // Exactly one title column: the first one marked title, or column 0.
  let titleAt = columns.findIndex((c) => c.type === 'title');
  if (titleAt < 0) titleAt = 0;
  const props: Property[] = [];
  const optionLookup = new Map<ID, Map<string, SelectOption>>();
  const propFor: (Property | null)[] = columns.map((column, index) => {
    const name = column.name.trim() === '' ? `${index + 1}` : column.name;
    const type = index === titleAt ? 'title' : column.type === 'title' ? 'text' : column.type;
    const prop: Property = { id: init.makeId(), name, type };
    if (type === 'title') prop.width = 280;
    if (type === 'number') prop.numberFormat = 'plain';
    if (type === 'select' || type === 'multiSelect') {
      const values = column.options.length > 0 ? column.options : distinctValues(preview.rows, index, type === 'multiSelect');
      const options: SelectOption[] = [];
      for (const value of values) options.push({ id: init.makeId(), name: value, color: nextOptionColor(options) });
      prop.options = options;
      optionLookup.set(prop.id, new Map(options.map((o) => [normalizeText(o.name), o])));
    }
    props.push(prop);
    return prop;
  });

  const keys = generateNKeysBetween(null, null, Math.max(1, preview.rows.length));
  const rows: Page[] = preview.rows.map((record, rowIndex) => {
    const values: Record<ID, PropValue> = {};
    let title = '';
    propFor.forEach((prop, column) => {
      if (!prop) return;
      const raw = (record[column] ?? '').trim();
      if (prop.type === 'title') {
        title = raw;
        return;
      }
      if (raw === '') return;
      const value = coerceCell(prop, raw, optionLookup.get(prop.id));
      if (value === undefined) dropped += 1;
      else values[prop.id] = value;
    });
    return makeRow(init, dbId, title, values, keys[rowIndex] ?? 'a0');
  });

  const meta: DatabaseMeta = {
    pageId: dbId,
    properties: props,
    views: [newTableView(init.makeId(), init.viewName, props)],
  };
  const page: Page = {
    ...blankPage(init.now),
    id: dbId,
    parentId: init.parentId,
    kind: 'database',
    title: init.title,
    order: init.order,
  };
  return { bundle: { pages: [page, ...rows], databases: [meta], assets: [] }, dropped, rowIds: rows.map((r) => r.id) };
}

function coerceCell(
  prop: Property,
  raw: string,
  options: ReadonlyMap<string, SelectOption> | undefined,
): PropValue | undefined {
  switch (prop.type) {
    case 'number':
      return parseLooseNumber(raw) ?? undefined;
    case 'checkbox':
      return TRUE_WORDS.has(raw.toLowerCase());
    case 'date': {
      const iso = toIsoDate(raw);
      return iso === null ? undefined : { start: iso };
    }
    case 'select':
    case 'status':
      return options?.get(normalizeText(raw))?.id ?? undefined;
    case 'multiSelect': {
      const ids = raw
        .split(/\s*,\s*/)
        .map((part) => options?.get(normalizeText(part))?.id)
        .filter((id): id is ID => id !== undefined);
      return ids.length > 0 ? ids : undefined;
    }
    default:
      return raw;
  }
}

function blankPage(now: number): Page {
  return {
    id: '',
    parentId: null,
    kind: 'page',
    title: '',
    icon: null,
    cover: null,
    order: 'a0',
    content: null,
    props: {},
    isFavorite: false,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeRow(init: DatabaseInit, dbId: ID, title: string, props: Record<ID, PropValue>, order: string): Page {
  return { ...blankPage(init.now), id: init.makeId(), parentId: dbId, title, props, order };
}

// ---- Markdown / Notion ----

const TAG = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?\/?>/;
const FENCE_LINE = /^\s{0,3}(```|~~~)/;
const ASIDE = /<aside>\s*([\s\S]*?)\s*<\/aside>/g;

interface ParseEnv {
  dir: string;
  ctx: ImportContext;
  report: ReportItem[];
  file: string;
  resolveImage: (href: string, pageId: ID, alt: string) => DocNode;
  resolvePage: (key: string) => ID | null;
}

/** Strips raw HTML outside code fences (DOMPurify when supplied) and reports once per file. */
function cleanHtml(source: string, env: ParseEnv): string {
  const strip = env.ctx.stripHtml ?? stripTags;
  let fenced = false;
  let touched = false;
  const lines = source.split('\n').map((line) => {
    if (FENCE_LINE.test(line)) {
      fenced = !fenced;
      return line;
    }
    if (fenced || !TAG.test(line)) return line;
    touched = true;
    return strip(line);
  });
  if (touched) env.report.push({ code: 'htmlStripped', detail: env.file });
  return lines.join('\n');
}

function parseBody(source: string, pageId: ID, env: ParseEnv): DocNode[] {
  // Notion callouts are <aside> blocks: keep them as real callouts instead of stripping them.
  const callouts: DocNode[] = [];
  const withoutAside = source.replace(ASIDE, (_m, inner: string) => {
    const icon = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u.exec(inner)?.[1];
    const body = markdownToBlocks(cleanHtml(icon ? inner.replace(/^\S+\s*/, '') : inner, env));
    callouts.push({ type: 'callout', attrs: icon ? { icon } : {}, content: body.length > 0 ? body : [{ type: 'paragraph' }] });
    return `\n\nDAFTAR-CALLOUT-${callouts.length - 1}\n\n`;
  });
  const blocks = markdownToBlocks(cleanHtml(withoutAside, env)).map((block) => {
    const marker = /^DAFTAR-CALLOUT-(\d+)$/.exec(block.content?.[0]?.text ?? '');
    return block.type === 'paragraph' && marker ? (callouts[Number(marker[1])] ?? block) : block;
  });
  return blocks.map((block) => resolveNode(block, pageId, env));
}

const ABSOLUTE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function resolveNode(node: DocNode, pageId: ID, env: ParseEnv): DocNode {
  if (node.type === 'image') {
    const src = typeof node.attrs?.['src'] === 'string' ? node.attrs['src'] : '';
    const alt = typeof node.attrs?.['alt'] === 'string' ? node.attrs['alt'] : '';
    if (/^https?:/i.test(src)) return node;
    return env.resolveImage(safeDecode(src), pageId, alt);
  }
  if (node.type === 'text') {
    const link = node.marks?.find((m) => m.type === 'link');
    const href = typeof link?.attrs?.['href'] === 'string' ? link.attrs['href'] : null;
    if (href !== null && !ABSOLUTE.test(href) && !href.startsWith('#')) {
      const target = resolvePath(env.dir, safeDecode(href.split('#')[0] ?? ''));
      const id = target === null ? null : env.resolvePage(stripKey(target));
      if (id !== null) return { type: 'pageMention', attrs: { pageId: id, label: node.text ?? '' } };
      env.report.push({ code: 'linkUnresolved', detail: href });
      const marks = (node.marks ?? []).filter((m) => m.type !== 'link');
      return marks.length > 0 ? { ...node, marks } : { type: 'text', text: node.text ?? '' };
    }
    return node;
  }
  return node.content ? { ...node, content: node.content.map((c) => resolveNode(c, pageId, env)) } : node;
}

/** Path key: no extension, Notion id suffix removed from every segment, case preserved. */
function stripKey(path: string): string {
  return stem(path).split('/').map(stripNotionId).join('/');
}

interface Entry {
  key: string;
  id: ID;
  kind: 'md' | 'csv' | 'virtual';
  file?: VirtualFile;
  title: string;
}

/** Extracts the page title: the first `# Heading`, else the file name. Returns the body without that heading. */
function splitTitle(source: string, fallback: string): { title: string; body: string } {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim() !== '');
  const match = at >= 0 ? /^#\s+(.+?)\s*#*\s*$/.exec(lines[at] ?? '') : null;
  if (match && at >= 0) {
    lines.splice(at, 1);
    return { title: match[1] ?? fallback, body: lines.join('\n') };
  }
  return { title: fallback, body: lines.join('\n') };
}

export function planFileImport(input: readonly VirtualFile[], ctx: ImportContext): ImportResult {
  const files = normalizeFiles(input);
  const report: ReportItem[] = [];
  const notion = files.some((f) => f.path.split('/').some((seg) => NOTION_ID.test(stem(seg))));

  const entries = new Map<string, Entry>();
  const images = new Map<string, VirtualFile>();
  const addEntry = (entry: Entry): void => {
    if (!entries.has(entry.key)) entries.set(entry.key, entry);
  };

  const csvFiles = files.filter((f) => extOf(f.path) === 'csv');
  const csvKeys = new Set(csvFiles.map((f) => stripKey(f.path)));
  for (const file of files) {
    const ext = extOf(file.path);
    const key = stripKey(file.path);
    if (ext === 'md' || ext === 'markdown') {
      addEntry({ key, id: ctx.makeId(), kind: 'md', file, title: stripNotionId(stem(basename(file.path))) });
    } else if (ext === 'csv') {
      // Notion also writes "<Name>_all.csv" (every column, unfiltered); the plain file is enough.
      if (key.endsWith('_all') && csvKeys.has(key.slice(0, -4))) {
        report.push({ code: 'csvDuplicateSkipped', detail: file.path });
        continue;
      }
      addEntry({ key, id: ctx.makeId(), kind: 'csv', file, title: stripNotionId(stem(basename(file.path))) });
    } else if (ext in IMAGE_EXT) {
      images.set(file.path.toLowerCase(), file);
    } else if (ext === 'svg') {
      report.push({ code: 'imageUnsupported', detail: file.path });
    } else {
      report.push({ code: 'unsupportedFile', detail: file.path });
    }
  }

  // Folders that have neither a page nor a database of the same name become empty container pages,
  // unless the folder only holds the rows of a database (`DB.csv` + `DB/`).
  const folderKeys = new Set<string>();
  for (const entry of entries.values()) {
    let dir = dirname(entry.key);
    while (dir !== '') {
      folderKeys.add(dir);
      dir = dirname(dir);
    }
  }
  for (const folder of folderKeys) {
    if (!entries.has(folder)) addEntry({ key: folder, id: ctx.makeId(), kind: 'virtual', title: basename(folder) });
  }

  const pages: Page[] = [];
  const databases: DatabaseMeta[] = [];
  const assets: Asset[] = [];
  const assetByPath = new Map<string, ID>();
  const rowKeys = new Set<string>();
  const dbRows = new Map<ID, { title: string; id: ID }[]>();
  const orderBuckets = new Map<string, Entry[]>();
  let dropped = 0;

  // Databases first: their rows claim `DB/<row>.md` files.
  const created: { entry: Entry; page: Page }[] = [];
  const parentIdOf = (key: string): ID | null => {
    const parent = entries.get(dirname(key));
    return parent ? parent.id : null;
  };
  const dbEntries = [...entries.values()].filter((e) => e.kind === 'csv' && e.file);
  for (const entry of dbEntries) {
    const preview = csvPreview(text(entry.file as VirtualFile));
    if (!preview) {
      report.push({ code: 'emptyCsv', detail: entry.key });
      entries.delete(entry.key);
      continue;
    }
    const built = buildCsvDatabase(preview, preview.columns, {
      title: entry.title,
      parentId: parentIdOf(entry.key),
      order: 'a0',
      now: ctx.now,
      makeId: ctx.makeId,
      viewName: ctx.names.defaultView,
      untitled: ctx.names.untitled,
    });
    // Reuse the pre-allocated id so that child pages and links resolve to it.
    const remap = new Map<ID, ID>([[built.bundle.pages[0]?.id ?? '', entry.id]]);
    const dbPage = built.bundle.pages[0];
    if (!dbPage) continue;
    const rowPages = built.bundle.pages.slice(1).map((row) => ({ ...row, parentId: entry.id }));
    created.push({ entry, page: { ...dbPage, id: entry.id } });
    pages.push(...rowPages);
    const meta = built.bundle.databases[0];
    if (meta) databases.push({ ...meta, pageId: remap.get(meta.pageId) ?? entry.id });
    dropped += built.dropped;
    dbRows.set(entry.id, rowPages.map((r) => ({ title: normalizeText(r.title.trim()), id: r.id })));
    if (preview.rows.some((r) => r.some((cell) => cell.includes('notion.so')))) {
      report.push({ code: 'notionLinksInCsv', detail: entry.title });
    }
  }
  if (dropped > 0) report.push({ code: 'csvCellsDropped', detail: String(dropped) });

  // A markdown file directly inside `DB/` whose title equals a row becomes that row's body.
  const rowBody = new Map<ID, Entry>();
  for (const entry of entries.values()) {
    if (entry.kind !== 'md') continue;
    const parent = entries.get(dirname(entry.key));
    if (parent?.kind !== 'csv') continue;
    const wanted = normalizeText(entry.title.trim());
    const rows = dbRows.get(parent.id) ?? [];
    const match = rows.find((row) => row.title === wanted);
    if (match) {
      rowBody.set(match.id, entry);
      entry.id = match.id;
      rowKeys.add(entry.key);
    }
  }

  const pageIdByKey = (key: string): ID | null => entries.get(key)?.id ?? null;

  const imageResolver = (fileDir: string) => (href: string, pageId: ID, alt: string): DocNode => {
    const target = resolvePath(fileDir, href);
    const file = target === null ? undefined : images.get(target.toLowerCase());
    if (!file || target === null) {
      report.push({ code: 'imageMissing', detail: href });
      return { type: 'paragraph', content: alt ? [{ type: 'text', text: alt }] : [] };
    }
    let assetId = assetByPath.get(target.toLowerCase());
    if (!assetId) {
      assetId = ctx.makeId();
      assetByPath.set(target.toLowerCase(), assetId);
      const type = IMAGE_EXT[extOf(file.path)] ?? 'application/octet-stream';
      if (ALLOWED_IMAGE_TYPES.has(type)) {
        assets.push({
          id: assetId,
          pageId,
          name: basename(file.path),
          type,
          size: file.data.length,
          createdAt: ctx.now,
          blob: new Blob([file.data as Uint8Array<ArrayBuffer>], { type }),
        });
      }
    }
    return { type: 'image', attrs: { assetId, alt, src: null, caption: '' } };
  };

  const contentFor = (entry: Entry): { title: string; content: unknown } => {
    if (!entry.file) return { title: entry.title, content: null };
    const env: ParseEnv = {
      dir: dirname(entry.file.path),
      ctx,
      report,
      file: entry.file.path,
      resolveImage: imageResolver(dirname(entry.file.path)),
      resolvePage: pageIdByKey,
    };
    const { title, body } = splitTitle(text(entry.file), entry.title);
    const blocks = parseBody(body, entry.id, env);
    const cleaned = sanitizeDoc({ type: 'doc', content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }] });
    if (cleaned.removed > 0) report.push({ code: 'urlRemoved', detail: entry.file.path });
    return { title, content: cleaned.doc };
  };

  // Row bodies (the row page already exists from the CSV).
  for (const [rowId, entry] of rowBody) {
    const row = pages.find((p) => p.id === rowId);
    if (!row) continue;
    row.content = contentFor(entry).content;
  }

  // Markdown rows that match no CSV record, and every ordinary page.
  for (const entry of entries.values()) {
    if (entry.kind === 'csv' || rowKeys.has(entry.key)) continue;
    const { title, content } = contentFor(entry);
    const parent = entries.get(dirname(entry.key));
    const page: Page = {
      ...blankPage(ctx.now),
      id: entry.id,
      parentId: parent ? parent.id : null,
      title: title.trim() === '' ? ctx.names.untitled : title,
      content,
    };
    created.push({ entry, page });
    const bucket = orderBuckets.get(dirname(entry.key)) ?? [];
    bucket.push(entry);
    orderBuckets.set(dirname(entry.key), bucket);
  }

  // Order keys: siblings are sorted by name; new roots go after the existing roots.
  const siblings = new Map<string, Page[]>();
  for (const { page } of created) {
    const bucketKey = page.parentId ?? '';
    const list = siblings.get(bucketKey) ?? [];
    list.push(page);
    siblings.set(bucketKey, list);
  }
  for (const [bucket, list] of siblings) {
    list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
    const keys = generateNKeysBetween(bucket === '' ? ctx.rootAfter : null, null, list.length);
    list.forEach((page, i) => {
      page.order = keys[i] ?? page.order;
    });
  }
  for (const { page } of created) pages.push(page);

  let finalPages = pages;
  const roots = pages.filter((p) => p.parentId === null);
  if (roots.length > 1) {
    const wrapper: Page = {
      ...blankPage(ctx.now),
      id: ctx.makeId(),
      title: ctx.names.imported,
      icon: '📥',
      order: generateNKeysBetween(ctx.rootAfter, null, 1)[0] ?? 'a0',
    };
    finalPages = [wrapper, ...pages.map((p) => (p.parentId === null ? { ...p, parentId: wrapper.id } : p))];
  }

  const bundle: Bundle = finalPages.length === 0 ? EMPTY_BUNDLE : { pages: finalPages, databases, assets };
  const onlyCsv = files.length > 0 && files.every((f) => extOf(f.path) === 'csv');
  return {
    bundle,
    report,
    source: notion ? 'notion' : onlyCsv ? 'csv' : 'markdown',
    pageCount: finalPages.filter((p) => p.kind === 'page').length,
    databaseCount: databases.length,
  };
}
