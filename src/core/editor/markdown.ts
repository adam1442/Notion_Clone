import type { DocMark, DocNode } from './docTypes';

/**
 * Markdown → TipTap JSON blocks (pure, DOM-free, so it is unit-testable and reusable by the
 * Markdown import in a later phase). Supports the subset the editor can represent:
 * headings (clamped to 3), paragraphs (single newlines become hard breaks, which matches what
 * people expect when pasting chat/notes), nested bullet/ordered/task lists, block quotes,
 * fenced code, horizontal rules, simple tables, standalone images and the inline marks
 * bold, italic, strike, code, highlight and links (including bare URLs).
 */

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;
const TABLE_DELIMITER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const IMAGE_ONLY = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/;

const text = (value: string, marks: DocMark[]): DocNode =>
  marks.length > 0 ? { type: 'text', text: value, marks } : { type: 'text', text: value };

interface InlinePattern {
  re: RegExp;
  build: (match: RegExpExecArray, marks: DocMark[]) => DocNode[];
}

function withMark(marks: DocMark[], mark: DocMark): DocMark[] {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark];
}

const PATTERNS: readonly InlinePattern[] = [
  {
    re: /\\([\\`*_{}[\]()#+\-.!~=|>])/,
    build: (m, marks) => [text(m[1] ?? '', marks)],
  },
  {
    re: /`([^`]+)`/,
    // Code excludes other marks, as in the editor schema.
    build: (m, marks) => [text(m[1] ?? '', withMark(marks, { type: 'code' }))],
  },
  {
    re: /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/,
    build: (m, marks) =>
      parseInline(m[1] ?? '', withMark(marks, { type: 'link', attrs: { href: m[2] ?? '' } })),
  },
  {
    re: /\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__/,
    build: (m, marks) => parseInline(m[1] ?? m[2] ?? '', withMark(marks, { type: 'bold' })),
  },
  {
    re: /~~(?=\S)(.+?)(?<=\S)~~/,
    build: (m, marks) => parseInline(m[1] ?? '', withMark(marks, { type: 'strike' })),
  },
  {
    re: /==(?=\S)(.+?)(?<=\S)==/,
    build: (m, marks) =>
      parseInline(m[1] ?? '', withMark(marks, { type: 'highlight', attrs: { tone: 'yellow' } })),
  },
  {
    re: /\*(?=[^\s*])(.+?)(?<=[^\s*])\*|(?<![\p{L}\p{N}])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\p{L}\p{N}])/u,
    build: (m, marks) => parseInline(m[1] ?? m[2] ?? '', withMark(marks, { type: 'italic' })),
  },
  {
    re: /https?:\/\/[^\s<>]+[^\s<>.,;:!?)'"،؛؟]/,
    build: (m, marks) => [text(m[0], withMark(marks, { type: 'link', attrs: { href: m[0] } }))],
  },
];

function parseInline(source: string, marks: DocMark[] = []): DocNode[] {
  const out: DocNode[] = [];
  let rest = source;
  while (rest.length > 0) {
    let best: { index: number; match: RegExpExecArray; pattern: InlinePattern } | null = null;
    for (const pattern of PATTERNS) {
      const match = pattern.re.exec(rest);
      if (match && (best === null || match.index < best.index)) {
        best = { index: match.index, match, pattern };
      }
    }
    if (!best) {
      out.push(text(rest, marks));
      break;
    }
    if (best.index > 0) out.push(text(rest.slice(0, best.index), marks));
    out.push(...best.pattern.build(best.match, marks));
    rest = rest.slice(best.index + best.match[0].length);
  }
  return out;
}

function paragraphFromLines(lines: string[]): DocNode {
  const content: DocNode[] = [];
  lines.forEach((line, i) => {
    if (i > 0) content.push({ type: 'hardBreak' });
    content.push(...parseInline(line.trim()));
  });
  return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
}

function inlineParagraph(value: string): DocNode {
  const content = parseInline(value);
  return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function indentOf(line: string): number {
  const expanded = line.replace(/\t/g, '    ');
  return expanded.length - expanded.trimStart().length;
}

function isBlockStart(line: string): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    HR.test(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line) ||
    IMAGE_ONLY.test(line.trim())
  );
}

type ListKind = 'bulletList' | 'orderedList' | 'taskList';

function itemKind(marker: string, body: string): ListKind {
  if (TASK.test(body)) return 'taskList';
  return /\d/.test(marker) ? 'orderedList' : 'bulletList';
}

/** Parses consecutive list lines that start at `lines[start]`; returns the list and next index. */
function parseList(lines: string[], start: number): { node: DocNode; next: number } {
  const first = LIST_ITEM.exec(lines[start] ?? '');
  const baseIndent = indentOf(lines[start] ?? '');
  const kind = itemKind(first?.[2] ?? '-', first?.[3] ?? '');
  const items: DocNode[] = [];
  let i = start;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const match = LIST_ITEM.exec(line);
    if (!match || indentOf(line) !== baseIndent) break;
    if (itemKind(match[2] ?? '-', match[3] ?? '') !== kind) break;

    let body = match[3] ?? '';
    let checked = false;
    const task = TASK.exec(body);
    if (task) {
      checked = task[1] !== ' ';
      body = task[2] ?? '';
    }
    i += 1;

    // Everything indented deeper than this item (or blank between) belongs to it.
    const nested: string[] = [];
    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (next.trim() === '') {
        const after = lines[i + 1];
        if (after !== undefined && after.trim() !== '' && indentOf(after) > baseIndent) {
          nested.push('');
          i += 1;
          continue;
        }
        break;
      }
      if (indentOf(next) <= baseIndent) break;
      nested.push(next);
      i += 1;
    }

    const children: DocNode[] = [inlineParagraph(body)];
    if (nested.length > 0) children.push(...parseBlocks(dedent(nested)));
    items.push(
      kind === 'taskList'
        ? { type: 'taskItem', attrs: { checked }, content: children }
        : { type: 'listItem', content: children },
    );
  }
  const node: DocNode = { type: kind, content: items };
  if (kind === 'orderedList') {
    const startNumber = Number.parseInt(first?.[2] ?? '1', 10);
    if (startNumber !== 1) node.attrs = { start: startNumber };
  }
  return { node, next: i };
}

function dedent(lines: string[]): string[] {
  const indents = lines.filter((l) => l.trim() !== '').map(indentOf);
  const min = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((l) => l.replace(/\t/g, '    ').slice(Math.min(min, indentOf(l))));
}

export function parseBlocks(lines: string[]): DocNode[] {
  const blocks: DocNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1] ?? '```';
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith(marker)) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      i += 1; // closing fence (or end of input for an unterminated block)
      const language = fence[2] ? fence[2].toLowerCase() : null;
      const code = body.join('\n');
      blocks.push({
        type: 'codeBlock',
        attrs: { language },
        ...(code ? { content: [{ type: 'text', text: code }] } : {}),
      });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        attrs: { level: Math.min(3, heading[1]?.length ?? 1) },
        content: parseInline(heading[2] ?? ''),
      });
      i += 1;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? '')) {
        inner.push(QUOTE.exec(lines[i] ?? '')?.[1] ?? '');
        i += 1;
      }
      const content = parseBlocks(inner);
      blocks.push({
        type: 'blockquote',
        content: content.length ? content : [{ type: 'paragraph' }],
      });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const { node, next } = parseList(lines, i);
      blocks.push(node);
      i = next;
      continue;
    }

    if (line.includes('|') && TABLE_DELIMITER.test(lines[i + 1] ?? '')) {
      const header = splitRow(line);
      const rows: DocNode[] = [
        {
          type: 'tableRow',
          content: header.map((cell) => ({
            type: 'tableHeader',
            content: [inlineParagraph(cell)],
          })),
        },
      ];
      i += 2;
      while (i < lines.length && (lines[i] ?? '').includes('|') && (lines[i] ?? '').trim() !== '') {
        const cells = splitRow(lines[i] ?? '');
        rows.push({
          type: 'tableRow',
          content: header.map((_, c) => ({
            type: 'tableCell',
            content: [inlineParagraph(cells[c] ?? '')],
          })),
        });
        i += 1;
      }
      blocks.push({ type: 'table', content: rows });
      continue;
    }

    const image = IMAGE_ONLY.exec(line.trim());
    if (image) {
      blocks.push({ type: 'image', attrs: { src: image[2] ?? '', alt: image[1] ?? '' } });
      i += 1;
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && (lines[i] ?? '').trim() !== '' && !isBlockStart(lines[i] ?? '')) {
      para.push(lines[i] ?? '');
      i += 1;
    }
    if (para.length === 0) {
      // Defensive: an unparseable line must still advance, otherwise we would loop forever.
      para.push(line);
      i += 1;
    }
    blocks.push(paragraphFromLines(para));
  }
  return blocks;
}

export function markdownToBlocks(source: string): DocNode[] {
  return parseBlocks(source.replace(/\r\n?/g, '\n').split('\n'));
}

/** Heuristic: does pasted plain text contain Markdown structure worth converting? */
export function looksLikeMarkdown(source: string): boolean {
  const s = source.replace(/\r\n?/g, '\n');
  if (
    /^(\s{0,3}#{1,6}\s|\s*[-*+]\s|\s*\d{1,9}[.)]\s|\s{0,3}>\s?|\s{0,3}(`{3,}|~{3,})|\s*\|.+\|)/m.test(
      s,
    )
  ) {
    return true;
  }
  return /\*\*\S.*?\S\*\*|\[[^\]]+\]\([^)\s]+\)|~~\S.*?\S~~|`[^`\n]+`/.test(s);
}

/** True if the whole string is exactly one http(s) URL (used for "paste URL over selection"). */
export function isSingleUrl(value: string): boolean {
  const trimmed = value.trim();
  return /^https?:\/\/[^\s]+$/i.test(trimmed);
}
