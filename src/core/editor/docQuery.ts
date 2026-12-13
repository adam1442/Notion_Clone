import type { ID } from '../model/types';
import { isDocNode, type DocNode } from './docTypes';

function visit(node: unknown, fn: (node: DocNode) => void): void {
  if (!isDocNode(node)) return;
  fn(node);
  for (const child of node.content ?? []) visit(child, fn);
}

/** Page ids mentioned (`pageMention` nodes) anywhere in a document, unique, in document order. */
export function extractMentionTargets(doc: unknown): ID[] {
  const found = new Set<ID>();
  visit(doc, (node) => {
    const id = node.attrs?.['pageId'];
    if (node.type === 'pageMention' && typeof id === 'string' && id !== '') found.add(id);
  });
  return [...found];
}

/** Asset ids referenced by image nodes (used to garbage-collect the `assets` table). */
export function collectAssetIds(doc: unknown): ID[] {
  const found = new Set<ID>();
  visit(doc, (node) => {
    const id = node.attrs?.['assetId'];
    if (node.type === 'image' && typeof id === 'string' && id !== '') found.add(id);
  });
  return [...found];
}

export interface DocImage {
  assetId: ID | null;
  /** Remote or data URL; only `https:`/`http:`/`data:image/` are accepted. */
  src: string | null;
}

/** The first image block of a document (depth-first, document order), or null. Used for board card covers. */
export function findFirstImage(doc: unknown): DocImage | null {
  let found: DocImage | null = null;
  const walk = (node: unknown): void => {
    if (found || !isDocNode(node)) return;
    if (node.type === 'image') {
      const assetId = node.attrs?.['assetId'];
      const src = node.attrs?.['src'];
      const safeSrc = typeof src === 'string' && /^(https?:|data:image\/)/i.test(src) ? src : null;
      if ((typeof assetId === 'string' && assetId !== '') || safeSrc) {
        found = {
          assetId: typeof assetId === 'string' && assetId !== '' ? assetId : null,
          src: safeSrc,
        };
        return;
      }
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  return found;
}

/**
 * Refreshes the stored `label` of every mention from the current page titles, so exports and
 * plain-text serialisation never show a stale name. Structural sharing: untouched subtrees keep
 * their identity and `changed` is false when nothing differed (the caller can skip a write).
 * `labelOf` returns null for unknown pages; their stored label is kept.
 */
export function syncMentionLabels(
  doc: DocNode,
  labelOf: (id: ID) => string | null,
): { doc: DocNode; changed: boolean } {
  let changed = false;
  const walk = (node: DocNode): DocNode => {
    if (node.type === 'pageMention') {
      const id = node.attrs?.['pageId'];
      const next = typeof id === 'string' ? labelOf(id) : null;
      if (next !== null && node.attrs?.['label'] !== next) {
        changed = true;
        return { ...node, attrs: { ...node.attrs, label: next } };
      }
      return node;
    }
    if (!node.content) return node;
    let touched = false;
    const content = node.content.map((child) => {
      const updated = walk(child);
      if (updated !== child) touched = true;
      return updated;
    });
    return touched ? { ...node, content } : node;
  };
  const result = walk(doc);
  return { doc: result, changed };
}
