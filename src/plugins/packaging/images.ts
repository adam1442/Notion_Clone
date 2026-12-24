/**
 * Plugin icon checks: PNG header parsing and a SVG validator.
 * Icons are rendered by the host, so an SVG must not be able to run script, load remote content or embed HTML.
 */

export const MAX_ICON_BYTES = 256 * 1024;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface PngInfo {
  width: number;
  height: number;
}

/** Reads the IHDR chunk. Returns null when the bytes are not a PNG. */
export function readPngInfo(bytes: Uint8Array): PngInfo | null {
  if (bytes.length < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  const type = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (type !== 'IHDR') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Returns an error message or null when the icon is fine. */
export function pngProblem(bytes: Uint8Array): string | null {
  const info = readPngInfo(bytes);
  if (!info) return 'not a valid PNG file';
  if (info.width !== info.height) return `PNG icon must be square (is ${info.width}×${info.height})`;
  if (info.width < 128) return `PNG icon must be at least 128×128 (is ${info.width}×${info.height})`;
  return null;
}

const FORBIDDEN_ELEMENTS = ['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'link', 'meta', 'style', 'animate', 'set', 'handler', 'listener'];

/**
 * Returns a list of problems (empty = the SVG is acceptable). Deliberately strict and string based: anything that
 * looks suspicious is rejected instead of being "cleaned", so what the author tested is what is shown.
 */
export function svgProblems(text: string): string[] {
  const problems: string[] = [];
  const lower = text.toLowerCase();
  if (!/<svg[\s>]/.test(lower)) problems.push('missing <svg> root element');
  if (/<!doctype|<!entity|<!\[cdata\[/.test(lower)) problems.push('DOCTYPE / ENTITY / CDATA are not allowed');
  if (/<\?(?!xml)/.test(lower)) problems.push('processing instructions are not allowed');
  for (const tag of FORBIDDEN_ELEMENTS) {
    // An optional namespace prefix (`<x:script>`) names the same element.
    if (new RegExp(`<\\s*(?:[\\w.-]+:)?${tag}[\\s/>]`).test(lower)) problems.push(`<${tag}> is not allowed`);
  }
  if (/[\s"'/]on[a-z]+\s*=/.test(lower)) problems.push('event-handler attributes (on*) are not allowed');
  if (/javascript:|vbscript:|data:text\/html/.test(lower)) problems.push('script URLs are not allowed');
  // External references: any href / src that does not point inside the document (`#id`) or at an image data URI.
  for (const m of lower.matchAll(/(?:xlink:href|href|src)\s*=\s*["']([^"']*)["']/g)) {
    const target = m[1].trim();
    if (target.startsWith('#')) continue;
    if (/^data:image\/(png|jpeg|gif|webp);base64,/.test(target)) continue;
    problems.push(`external reference "${target.slice(0, 40)}" is not allowed`);
  }
  for (const m of lower.matchAll(/url\(\s*["']?([^)"']*)/g)) {
    if (!m[1].trim().startsWith('#')) problems.push(`external url(${m[1].slice(0, 40)}) is not allowed`);
  }
  if (/@import/.test(lower)) problems.push('@import is not allowed');
  // Both would let `url(` or a URL scheme hide from the checks above.
  if (/&#|\\/.test(lower)) problems.push('numeric character references and backslash escapes are not allowed');
  return problems;
}
