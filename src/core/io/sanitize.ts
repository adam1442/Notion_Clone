import { isDocNode, type DocNode } from '../editor/docTypes';
import { normalizeUrl } from '../editor/url';

/**
 * Security boundary for content that did not come from our own editor (imports, pasted JSON).
 * Rules (docs/SECURITY.md): links may only use http, https, mailto, tel; an image may only reference an
 * imported asset or an http(s) URL — never `javascript:`, `data:` or `file:`; node/mark types are not
 * filtered here (the editor schema drops unknown ones), only *URLs* and *depth* are.
 */

const MAX_DEPTH = 64;

export interface SanitizeResult {
  doc: unknown;
  /** Number of URLs or nodes that were removed or neutralised. */
  removed: number;
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = normalizeUrl(value);
  return normalized !== null && /^https?:/i.test(normalized) ? normalized : null;
}

export function sanitizeDoc(doc: unknown): SanitizeResult {
  let removed = 0;
  const clean = (node: DocNode, depth: number): DocNode | null => {
    if (depth > MAX_DEPTH) {
      removed += 1;
      return null;
    }
    const next: DocNode = { ...node };
    if (node.marks) {
      next.marks = node.marks.flatMap((mark) => {
        if (mark.type !== 'link') return [mark];
        const href = normalizeUrl(typeof mark.attrs?.['href'] === 'string' ? mark.attrs['href'] : '');
        if (href === null) {
          removed += 1;
          return [];
        }
        return [{ ...mark, attrs: { ...mark.attrs, href } }];
      });
    }
    if (node.attrs) {
      const attrs: Record<string, unknown> = { ...node.attrs };
      if (node.type === 'image' && 'src' in attrs) {
        const src = safeHttpUrl(attrs['src']);
        if (src === null && attrs['src'] !== null && attrs['src'] !== undefined) removed += 1;
        attrs['src'] = src;
      }
      if (node.type === 'bookmark' && 'url' in attrs) {
        const url = safeHttpUrl(attrs['url']);
        if (url === null && attrs['url'] !== '') removed += 1;
        attrs['url'] = url ?? '';
      }
      next.attrs = attrs;
    }
    if (node.content) {
      next.content = node.content
        .filter(isDocNode)
        .map((child) => clean(child, depth + 1))
        .filter((child): child is DocNode => child !== null);
    }
    return next;
  };
  if (!isDocNode(doc)) return { doc: null, removed: 0 };
  const result = clean(doc, 0);
  return { doc: result, removed };
}

/** Last-resort tag stripper used where no DOM (DOMPurify) is available; the UI layer injects DOMPurify. */
export function stripTags(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '');
}
