/**
 * Link detection for console/terminal text (pure): URLs, `file:///` URIs, `path:line:col`, `path(line,col)`.
 * Paths may contain Persian/any non-ASCII characters. Spaces are only supported in the MSBuild `path(line,col)` form
 * anchored at the start of a line (free text with spaces is ambiguous).
 */
export type LinkKind = 'url' | 'file';

export interface LogLink {
  start: number;
  end: number;
  kind: LinkKind;
  text: string;
  url?: string;
  path?: string;
  line?: number;
  column?: number;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/g;
const FILE_URI_RE = /\bfile:\/\/\/[^\s<>"'`]+/g;
const MSBUILD_RE = /^(\s*(?:\d+>)?\s*)((?:[A-Za-z]:|\\\\|\/)?[^\s(][^()\r\n]*?\.[\p{L}\p{N}]{1,10})\((\d+)(?:,(\d+))?(?:,\d+,\d+)?\)(?=\s*:)/u;
const KNOWN_EXT = 'cs|csx|csproj|fsproj|vbproj|sln|slnx|json|xml|props|targets|razor|cshtml|md|txt|config|yml|yaml|fs|vb|ts|tsx|js|ps1|sh|http|editorconfig|log|trx';
const FREE_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}_/\\.:-])((?:[A-Za-z]:[\\/]|\\\\[^\s\\/:*?"<>|]+[\\/]|\.{1,2}[\\/]|\/)?(?:[^\s:*?"<>|()\[\]'` + '`' + String.raw`,;\\/]+[\\/])*[^\s:*?"<>|()\[\]'` + '`' + String.raw`,;\\/]+?\.(?:[\p{L}\p{N}]{1,10}))(?::(?:line\s+)?(\d+)(?::(\d+))?)?(?![\p{L}\p{N}_])`,
  'gu',
);
const BARE_EXT = new RegExp(`\\.(?:${KNOWN_EXT})$`, 'i');

function trimUrl(u: string): string {
  let s = u.replace(/[.,;:!?]+$/, '');
  while (s.endsWith(')') && (s.match(/\(/g)?.length ?? 0) < (s.match(/\)/g)?.length ?? 0)) s = s.slice(0, -1).replace(/[.,;:!?]+$/, '');
  return s;
}

const hasSep = (p: string): boolean => /[\\/]/.test(p) || /^[A-Za-z]:/.test(p);

export function findLinks(line: string): LogLink[] {
  const out: LogLink[] = [];
  const overlaps = (s: number, e: number): boolean => out.some((l) => s < l.end && e > l.start);

  for (const m of line.matchAll(URL_RE)) {
    const text = trimUrl(m[0]);
    out.push({ start: m.index, end: m.index + text.length, kind: 'url', text, url: text });
  }
  for (const m of line.matchAll(FILE_URI_RE)) {
    if (overlaps(m.index, m.index + m[0].length)) continue;
    const text = m[0].replace(/[.,;:!?)\]]+$/, '');
    let path = text;
    try {
      path = decodeURIComponent(text.replace(/^file:\/\/\//, ''));
    } catch { /* keep raw */ }
    out.push({ start: m.index, end: m.index + text.length, kind: 'file', text, path: path.replace(/^([A-Za-z])%3A/i, '$1:'), url: text });
  }
  const ms = MSBUILD_RE.exec(line);
  if (ms) {
    const start = ms[1].length;
    const end = start + ms[2].length + ms[0].slice(ms[1].length + ms[2].length).length;
    if (!overlaps(start, end)) out.push({ start, end, kind: 'file', text: line.slice(start, end), path: ms[2].replace(/\\/g, '/'), line: Number(ms[3]), column: ms[4] ? Number(ms[4]) : undefined });
  }
  for (const m of line.matchAll(FREE_RE)) {
    const path = m[1];
    const hasLine = m[2] !== undefined;
    if (!hasSep(path) && !BARE_EXT.test(path)) continue;
    if (!hasSep(path) && !hasLine && !BARE_EXT.test(path)) continue;
    if (/^\d+(\.\d+)+$/.test(path)) continue;
    const start = m.index;
    const end = m.index + m[0].length;
    if (overlaps(start, end)) continue;
    out.push({ start, end, kind: 'file', text: m[0], path: path.replace(/\\/g, '/'), line: hasLine ? Number(m[2]) : undefined, column: m[3] ? Number(m[3]) : undefined });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** First http(s) URL on the line that looks like a server endpoint (for the “Open in Browser” chip). */
export function detectServerUrl(line: string): string | undefined {
  const m = /\b(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|\+|\*)(?::\d+)?[^\s]*)/i.exec(line);
  if (!m) return undefined;
  return m[1].replace(/[.,;]+$/, '').replace('//0.0.0.0', '//localhost').replace('//+', '//localhost').replace('//*', '//localhost');
}

/** Resolves a (possibly relative) link path against `cwd`. */
export function resolveLinkPath(path: string, cwd?: string): string {
  const p = path.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(p) || p.startsWith('/') || p.startsWith('//') || !cwd) return p;
  const parts = cwd.replace(/\\/g, '/').split('/');
  for (const seg of p.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}
