/**
 * Security policy of the Markdown renderer. Everything that decides "may this URL / image / size be used?" lives here so it
 * can be unit-tested without a DOM. The renderer itself (`Markdown.tsx`) never builds HTML strings; it only asks this module.
 */

/** Longest Markdown source that is parsed. Longer input is cut and a notice is shown. */
export const MAX_MARKDOWN_BYTES = 256 * 1024;
/** Largest decoded `data:` image that is displayed. */
export const MAX_DATA_IMAGE_BYTES = 1024 * 1024;
/** Block nesting beyond this depth is shown as plain text (defends against `>>>>>…` bombs). */
export const MAX_NESTING_DEPTH = 24;

const ALLOWED_LINK_SCHEMES: readonly string[] = ['https:', 'http:', 'mailto:'];
const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]*={0,2})$/i;
const BLOB_IMAGE = /^blob:/i;
/** C0 controls, DEL, whitespace and zero-width characters that browsers ignore inside a URL scheme (`java\tscript:`). */
// eslint-disable-next-line no-control-regex
const URL_NOISE = /[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g;

export interface TruncatedText {
  text: string;
  truncated: boolean;
}

/** Cuts `source` to at most `maxBytes` UTF-8 bytes without leaving a broken trailing character. */
export function truncateMarkdown(source: string, maxBytes: number = MAX_MARKDOWN_BYTES): TruncatedText {
  // Cheap pre-check: UTF-8 needs at most 3 bytes per UTF-16 unit, at least 1.
  if (source.length * 3 <= maxBytes) return { text: source, truncated: false };
  const bytes = new TextEncoder().encode(source);
  if (bytes.length <= maxBytes) return { text: source, truncated: false };
  const decoded = new TextDecoder('utf-8').decode(bytes.subarray(0, maxBytes));
  // A cut multi-byte sequence decodes to U+FFFD at the very end.
  return { text: decoded.replace(/\ufffd+$/, ''), truncated: true };
}

export type LinkTarget =
  | { kind: 'external'; url: string }
  | { kind: 'anchor'; id: string }
  | { kind: 'blocked'; reason: string };

/** Classifies a Markdown link destination. Only https/http/mailto and in-document anchors are ever actionable. */
export function classifyLink(href: string): LinkTarget {
  const cleaned = href.replace(URL_NOISE, '');
  if (cleaned === '') return { kind: 'blocked', reason: 'empty link' };
  if (cleaned.startsWith('#')) {
    const id = cleaned.slice(1);
    return id === '' ? { kind: 'blocked', reason: 'empty anchor' } : { kind: 'anchor', id: safeDecode(id) };
  }
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
  if (!scheme) return { kind: 'blocked', reason: 'relative links cannot be opened' };
  const lower = `${scheme[1].toLowerCase()}:`;
  if (!ALLOWED_LINK_SCHEMES.includes(lower)) return { kind: 'blocked', reason: `${lower} links are not allowed` };
  try {
    const url = new URL(cleaned);
    if ((lower === 'https:' || lower === 'http:') && url.hostname === '') return { kind: 'blocked', reason: 'link has no host' };
    return { kind: 'external', url: url.href };
  } catch {
    return { kind: 'blocked', reason: 'malformed link' };
  }
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Decoded byte length of a base64 payload. */
function base64Bytes(payload: string): number {
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.floor((payload.length * 3) / 4) - padding;
}

/** `data:image/(png|jpeg|gif|webp);base64,…` up to 1 MiB. SVG data URIs are rejected (they can carry script and external references). */
export function isSafeDataImage(src: string): boolean {
  const match = DATA_IMAGE.exec(src.trim());
  return match !== null && base64Bytes(match[2]) <= MAX_DATA_IMAGE_BYTES;
}

/**
 * Normalises a package-relative path (`./img/a.png`, `img//a.png`). Returns `null` for anything that could leave the package:
 * schemes, absolute paths, UNC, drive letters, backslashes, `..` that escapes, NUL.
 */
export function normalizePackagePath(raw: string): string | null {
  const noQuery = raw.split(/[?#]/, 1)[0];
  const decoded = safeDecode(noQuery);
  if (decoded === '' || /[\u0000\\]/.test(decoded) || decoded.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return null;
  const out: string[] = [];
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.length === 0 ? null : out.join('/');
}

export type ImageSource =
  | { kind: 'url'; url: string }
  | { kind: 'package'; path: string }
  | { kind: 'blocked'; reason: string };

/** Decides where an image may come from. Remote images are never loaded (privacy + CSP). */
export function classifyImage(src: string): ImageSource {
  const trimmed = src.trim();
  if (/^data:/i.test(trimmed)) return isSafeDataImage(trimmed) ? { kind: 'url', url: trimmed } : { kind: 'blocked', reason: 'unsupported or oversized data image' };
  if (BLOB_IMAGE.test(trimmed)) return { kind: 'blocked', reason: 'blob images are only created by the app' };
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed.replace(URL_NOISE, '')) || trimmed.startsWith('//')) return { kind: 'blocked', reason: 'remote images are not loaded' };
  const path = normalizePackagePath(trimmed);
  return path ? { kind: 'package', path } : { kind: 'blocked', reason: 'invalid image path' };
}

/** GitHub-like heading slug; keeps Unicode letters so Persian headings get usable anchors. */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}
