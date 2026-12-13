import { isDocNode, type DocNode } from '../editor/docTypes';
import type { DatabaseMeta, Property } from '../model/database';
import type { Page, PropValue } from '../model/types';

/** Nodes that do not end a line of text. Everything else is a block and is followed by a newline. */
const INLINE_TYPES = new Set(['text', 'hardBreak', 'pageMention']);
/** Attributes of atom nodes that carry text a reader would search for. */
const TEXT_ATTRS: Readonly<Record<string, readonly string[]>> = {
  pageMention: ['label'],
  image: ['alt', 'caption'],
  bookmark: ['title', 'url'],
};

/** Hard cap: a pasted novel must not make the index (and its JSON snapshot) explode. */
export const MAX_BODY_CHARS = 100_000;

/** Plain text of a TipTap document, blocks separated by newlines. Pure and tolerant of any input. */
export function extractDocText(doc: unknown, maxChars = MAX_BODY_CHARS): string {
  const out: string[] = [];
  let length = 0;
  const push = (value: string): void => {
    if (value === '' || length >= maxChars) return;
    out.push(value);
    length += value.length;
  };
  const walk = (node: DocNode): void => {
    if (length >= maxChars) return;
    if (typeof node.text === 'string') push(node.text);
    for (const attr of TEXT_ATTRS[node.type] ?? []) {
      const value = node.attrs?.[attr];
      if (typeof value === 'string') push(value);
    }
    if (node.type === 'hardBreak') push('\n');
    for (const child of node.content ?? []) if (isDocNode(child)) walk(child);
    if (!INLINE_TYPES.has(node.type)) push('\n');
  };
  if (isDocNode(doc)) walk(doc);
  return out.join('').slice(0, maxChars);
}

/** Words in a text, counted on whitespace (CJK is out of scope for this product). */
export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:[’'‌-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

function optionName(prop: Property, id: string): string {
  return prop.options?.find((option) => option.id === id)?.name ?? '';
}

function valueText(prop: Property, value: PropValue): string {
  if (value === null || typeof value === 'boolean') return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return prop.type === 'select' || prop.type === 'status' ? optionName(prop, value) : value;
  }
  if (Array.isArray(value)) {
    return value.map((id) => (prop.type === 'multiSelect' ? optionName(prop, id) : id)).join(' ');
  }
  return [value.start, value.end].filter((part): part is string => typeof part === 'string').join(' ');
}

/**
 * Searchable text of a database row's properties (option *names*, not ids). The title is indexed
 * separately and the computed time columns are skipped.
 */
export function rowPropsText(page: Page, meta: DatabaseMeta | undefined): string {
  if (!meta) return '';
  const parts: string[] = [];
  for (const prop of meta.properties) {
    if (prop.type === 'title' || prop.type === 'createdTime' || prop.type === 'updatedTime') continue;
    const text = valueText(prop, page.props[prop.id] ?? null);
    if (text !== '') parts.push(text);
  }
  return parts.join(' ');
}
