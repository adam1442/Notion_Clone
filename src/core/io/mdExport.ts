import { isDocNode, type DocNode } from '../editor/docTypes';
import { getCellValue } from '../query/values';
import { valueToText } from '../database/coerce';
import type { DatabaseMeta, Property } from '../model/database';
import type { Asset, ID, Page } from '../model/types';
import { toCsv } from './csv';

/** Pure TipTap JSON -> Markdown, plus the page-tree -> files mapping used by the zip export. */

export interface MdContext {
  /** Relative URL of an exported asset, or null when it is not part of the export. */
  assetPath: (assetId: ID) => string | null;
  /** Relative URL of another exported page, or null (the mention is then written as plain text). */
  pageLink: (pageId: ID) => string | null;
  /** Markdown table of an embedded database block. */
  databaseTable: (databaseId: ID) => string | null;
}

export const NO_CONTEXT: MdContext = {
  assetPath: () => null,
  pageLink: () => null,
  databaseTable: () => null,
};

const ESCAPE = /([\\`*_[\]<>~|])/g;
const escapeText = (text: string): string => text.replace(ESCAPE, '\\$1');

function wrapMarks(node: DocNode, ctx: MdContext): string {
  const raw = node.text ?? '';
  const marks = new Set((node.marks ?? []).map((m) => m.type));
  let out = marks.has('code') ? `\`${raw.replace(/`/g, "'")}\`` : escapeText(raw);
  if (marks.has('bold')) out = `**${out}**`;
  if (marks.has('italic')) out = `*${out}*`;
  if (marks.has('strike')) out = `~~${out}~~`;
  if (marks.has('underline')) out = `<u>${out}</u>`;
  if (marks.has('highlight')) out = `==${out}==`;
  const link = node.marks?.find((m) => m.type === 'link');
  const href = typeof link?.attrs?.['href'] === 'string' ? link.attrs['href'] : null;
  if (href !== null) out = `[${out}](${href.replace(/\)/g, '%29')})`;
  void ctx;
  return out;
}

export function inlineToMarkdown(node: DocNode, ctx: MdContext): string {
  let out = '';
  for (const child of node.content ?? []) {
    if (child.type === 'text') out += wrapMarks(child, ctx);
    else if (child.type === 'hardBreak') out += '  \n';
    else if (child.type === 'dateMention') out += typeof child.attrs?.['date'] === 'string' ? child.attrs['date'] : '';
    else if (child.type === 'mathInline') out += `$${typeof child.attrs?.['latex'] === 'string' ? child.attrs['latex'] : ''}$`;
    else if (child.type === 'pageMention') {
      const label = typeof child.attrs?.['label'] === 'string' ? child.attrs['label'] : '';
      const pageId = typeof child.attrs?.['pageId'] === 'string' ? child.attrs['pageId'] : '';
      const link = ctx.pageLink(pageId);
      out += link ? `[${escapeText(label)}](${link})` : escapeText(label);
    } else out += inlineToMarkdown(child, ctx);
  }
  return out;
}

const indentLines = (text: string, prefix: string, first = prefix): string =>
  text
    .split('\n')
    .map((line, i) => (line === '' ? '' : `${i === 0 ? first : prefix}${line}`))
    .join('\n');

function cell(node: DocNode, ctx: MdContext): string {
  return (node.content ?? [])
    .map((block) => inlineToMarkdown(block, ctx))
    .join('<br>')
    .replace(/(?<!\\)\|/g, '\\|')
    .replace(/\n/g, ' ');
}

function table(node: DocNode, ctx: MdContext): string {
  const rows = (node.content ?? []).map((row) => (row.content ?? []).map((c) => cell(c, ctx)));
  const width = Math.max(1, ...rows.map((r) => r.length));
  const pad = (r: string[]): string => `| ${[...r, ...Array<string>(width - r.length).fill('')].join(' | ')} |`;
  const [head = [], ...body] = rows;
  return [pad(head), `| ${Array<string>(width).fill('---').join(' | ')} |`, ...body.map(pad)].join('\n');
}

function listItems(node: DocNode, ctx: MdContext): string {
  const ordered = node.type === 'orderedList';
  const start = typeof node.attrs?.['start'] === 'number' ? node.attrs['start'] : 1;
  return (node.content ?? [])
    .map((item, index) => {
      let marker = ordered ? `${start + index}. ` : '- ';
      if (node.type === 'taskList') marker = `- [${item.attrs?.['checked'] === true ? 'x' : ' '}] `;
      const body = blocksToMarkdown(item.content ?? [], ctx, true);
      return indentLines(body, ' '.repeat(marker.length), marker);
    })
    .join('\n');
}

function fenceFor(code: string): string {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length));
  return '`'.repeat(longest + 1);
}

function block(node: DocNode, ctx: MdContext): string {
  switch (node.type) {
    case 'paragraph':
      return inlineToMarkdown(node, ctx);
    case 'heading': {
      const level = typeof node.attrs?.['level'] === 'number' ? node.attrs['level'] : 1;
      return `${'#'.repeat(Math.min(6, Math.max(1, level)))} ${inlineToMarkdown(node, ctx)}`;
    }
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return listItems(node, ctx);
    case 'blockquote':
      return (blocksToMarkdown(node.content ?? [], ctx) || '').split('\n').map((l) => (l === '' ? '>' : `> ${l}`)).join('\n');
    case 'callout': {
      const icon = typeof node.attrs?.['icon'] === 'string' ? `${node.attrs['icon']} ` : '';
      const inner = blocksToMarkdown(node.content ?? [], ctx);
      return indentLines(inner, '> ', `> ${icon}`).replace(/^(?=\n)/gm, '>');
    }
    case 'toggle': {
      const [summary, ...rest] = node.content ?? [];
      const head = summary ? inlineToMarkdown(summary, ctx) : '';
      return `<details>\n<summary>${head}</summary>\n\n${blocksToMarkdown(rest, ctx)}\n\n</details>`;
    }
    case 'codeBlock': {
      const code = (node.content ?? []).map((c) => c.text ?? '').join('');
      const lang = typeof node.attrs?.['language'] === 'string' ? node.attrs['language'] : '';
      const fence = fenceFor(code);
      return `${fence}${lang}\n${code}\n${fence}`;
    }
    case 'horizontalRule':
      return '---';
    case 'table':
      return table(node, ctx);
    case 'image': {
      const assetId = typeof node.attrs?.['assetId'] === 'string' ? node.attrs['assetId'] : null;
      const src = typeof node.attrs?.['src'] === 'string' ? node.attrs['src'] : null;
      const url = (assetId !== null ? ctx.assetPath(assetId) : null) ?? src;
      const alt = typeof node.attrs?.['alt'] === 'string' ? node.attrs['alt'] : '';
      const caption = typeof node.attrs?.['caption'] === 'string' && node.attrs['caption'] !== '' ? `\n\n*${escapeText(node.attrs['caption'])}*` : '';
      return url ? `![${escapeText(alt)}](${url.replace(/ /g, '%20')})${caption}` : alt ? escapeText(alt) : '';
    }
    case 'bookmark': {
      const url = typeof node.attrs?.['url'] === 'string' ? node.attrs['url'] : '';
      const title = typeof node.attrs?.['title'] === 'string' && node.attrs['title'] !== '' ? node.attrs['title'] : url;
      const description = typeof node.attrs?.['description'] === 'string' && node.attrs['description'] !== '' ? `\n\n> ${escapeText(node.attrs['description'])}` : '';
      return url ? `[${escapeText(title)}](${url})${description}` : '';
    }
    case 'mathBlock':
      return `$$\n${typeof node.attrs?.['latex'] === 'string' ? node.attrs['latex'] : ''}\n$$`;
    case 'mermaid': {
      const source = typeof node.attrs?.['source'] === 'string' ? node.attrs['source'] : '';
      const fence = fenceFor(source);
      return `${fence}mermaid\n${source}\n${fence}`;
    }
    case 'tableOfContents':
      return '';
    case 'databaseBlock': {
      const id = typeof node.attrs?.['databaseId'] === 'string' ? node.attrs['databaseId'] : '';
      return ctx.databaseTable(id) ?? '';
    }
    default:
      return node.content ? blocksToMarkdown(node.content, ctx) : '';
  }
}

export function blocksToMarkdown(nodes: readonly DocNode[], ctx: MdContext, tight = false): string {
  const parts = nodes.map((node) => block(node, ctx));
  // Consecutive list items of a tight list are separated by single newlines.
  return parts.filter((p, i) => p !== '' || (i > 0 && !tight)).join(tight ? '\n' : '\n\n').trim();
}

export function docToMarkdown(doc: unknown, ctx: MdContext = NO_CONTEXT): string {
  if (!isDocNode(doc)) return '';
  return blocksToMarkdown(doc.content ?? [], ctx);
}

// ---- databases ----

export function cellText(page: Page, prop: Property): string {
  const value = getCellValue(page, prop);
  if (prop.type === 'checkbox') return value === true ? 'true' : 'false';
  if (prop.type === 'title') return page.title;
  return valueToText(prop, value) ?? '';
}

export function databaseToCsv(meta: DatabaseMeta, rows: readonly Page[]): string {
  const props = meta.properties;
  return toCsv([props.map((p) => p.name), ...rows.map((row) => props.map((p) => cellText(row, p)))]);
}

export function databaseToMarkdownTable(meta: DatabaseMeta, rows: readonly Page[], limit = 1000): string {
  const props = meta.properties;
  const esc = (v: string): string => v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const head = `| ${props.map((p) => esc(p.name)).join(' | ')} |`;
  const rule = `| ${props.map(() => '---').join(' | ')} |`;
  const body = rows.slice(0, limit).map((row) => `| ${props.map((p) => esc(cellText(row, p))).join(' | ')} |`);
  return [head, rule, ...body].join('\n');
}

// ---- page tree -> files ----

export interface ExportFile {
  path: string;
  data: string | Uint8Array;
}

export interface ExportSource {
  pages: ReadonlyMap<ID, Page>;
  metas: ReadonlyMap<ID, DatabaseMeta>;
  assets: ReadonlyMap<ID, { asset: Asset; bytes: Uint8Array }>;
  untitled: string;
}

const UNSAFE_NAME = /[\\/:*?"<>|]/g;

/** Replaces path-hostile characters (and control characters) so a title is a valid file name on every OS. */
function cleanName(value: string, replacement: string): string {
  return [...value.replace(UNSAFE_NAME, replacement)].map((ch) => (ch.charCodeAt(0) < 32 ? replacement : ch)).join('');
}

export function safeFileName(title: string, taken: Set<string>, fallback: string): string {
  const base = cleanName(title, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || fallback;
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} (${n})`;
  taken.add(name.toLowerCase());
  return name;
}

const hasContent = (doc: unknown): boolean => isDocNode(doc) && (doc.content ?? []).some((n) => block(n, NO_CONTEXT) !== '');

/**
 * Maps pages (and their live descendants) to files: `Title.md` next to a `Title/` folder holding the
 * children; a database becomes `Title.md` (with a Markdown table) + `Title.csv`; every referenced image is
 * copied to `assets/` (shared by the whole export). Links between exported pages become relative links.
 */
export function exportPagesToFiles(rootIds: readonly ID[], source: ExportSource): ExportFile[] {
  const files: ExportFile[] = [];
  const children = new Map<ID | null, Page[]>();
  for (const page of source.pages.values()) {
    if (page.archivedAt !== null) continue;
    const list = children.get(page.parentId) ?? [];
    list.push(page);
    children.set(page.parentId, list);
  }
  for (const list of children.values()) list.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));

  // Pass 1: decide every path so that links can point forward.
  const paths = new Map<ID, string>();
  const plan = (page: Page, folder: string, taken: Set<string>): void => {
    const name = safeFileName(page.title, taken, source.untitled);
    paths.set(page.id, `${folder}${name}.md`);
    const kids = children.get(page.id) ?? [];
    if (kids.length > 0) {
      const inner = new Set<string>();
      for (const kid of kids) plan(kid, `${folder}${name}/`, inner);
    }
  };
  const topTaken = new Set<string>(['assets']);
  const roots = rootIds.map((id) => source.pages.get(id)).filter((p): p is Page => p !== undefined);
  for (const root of roots) plan(root, '', topTaken);

  const usedAssets = new Set<ID>();
  const assetFileName = (id: ID): string | null => {
    const entry = source.assets.get(id);
    return entry ? `assets/${id}-${cleanName(entry.asset.name, '_')}` : null;
  };

  const relative = (from: string, to: string): string => {
    const depth = from.split('/').length - 1;
    return encodeURI(`${'../'.repeat(depth)}${to}`);
  };

  const render = (page: Page, path: string): void => {
    const meta = page.kind === 'database' ? source.metas.get(page.id) : undefined;
    const rowsOf = (id: ID): Page[] => children.get(id) ?? [];
    const ctx: MdContext = {
      assetPath: (id) => {
        const file = assetFileName(id);
        if (file === null) return null;
        usedAssets.add(id);
        return relative(path, file);
      },
      pageLink: (id) => {
        const target = paths.get(id);
        return target ? relative(path, target) : null;
      },
      databaseTable: (id) => {
        const embedded = source.metas.get(id);
        return embedded ? databaseToMarkdownTable(embedded, rowsOf(id)) : null;
      },
    };
    const parts = [`# ${escapeText(page.title || source.untitled)}`];
    if (meta) {
      parts.push(databaseToMarkdownTable(meta, rowsOf(page.id)));
      files.push({ path: path.replace(/\.md$/, '.csv'), data: databaseToCsv(meta, rowsOf(page.id)) });
    }
    const body = docToMarkdown(page.content, ctx);
    if (body !== '') parts.push(body);
    files.push({ path, data: `${parts.join('\n\n')}\n` });
  };

  const visit = (page: Page): void => {
    const path = paths.get(page.id);
    if (path === undefined) return;
    const isRowOfDatabase = page.parentId !== null && source.pages.get(page.parentId)?.kind === 'database';
    // Rows without a body are fully described by the CSV; do not create empty files for them.
    if (!(isRowOfDatabase && !hasContent(page.content))) render(page, path);
    for (const kid of children.get(page.id) ?? []) visit(kid);
  };
  for (const root of roots) visit(root);

  for (const id of usedAssets) {
    const entry = source.assets.get(id);
    const file = assetFileName(id);
    if (entry && file) files.push({ path: file, data: entry.bytes });
  }
  return files;
}
