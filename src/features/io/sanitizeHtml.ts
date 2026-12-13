import DOMPurify from 'dompurify';

/**
 * HTML hygiene (docs/SECURITY.md). DOMPurify removes scripts, event handlers and `javascript:` URLs from
 * pasted HTML before ProseMirror parses it, and reduces imported raw HTML to its text.
 */
export function sanitizePastedHtml(html: string): string {
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'link', 'meta'] });
}

/** Text content of an HTML fragment, safely (nothing is ever attached to the live document). */
export function htmlToText(html: string): string {
  const clean = DOMPurify.sanitize(html, { ALLOWED_TAGS: [], KEEP_CONTENT: true });
  return new DOMParser().parseFromString(clean, 'text/html').body.textContent ?? '';
}
