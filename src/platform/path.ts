/**
 * Canonical path helpers. Internal paths are absolute, forward-slash, with an upper-case drive letter
 * (`C:/Users/me/proj`) or POSIX style (`/home/me`). Windows case-insensitivity is handled only by
 * `normalizeKey()` — use it for Map keys / equality, never for display.
 */

const DRIVE = /^([A-Za-z]):(?:\/|$)/;

export function isWindowsPath(p: string): boolean {
  return /^[A-Za-z]:/.test(p) || p.startsWith('//') || p.startsWith('\\\\');
}

export function normalize(input: string): string {
  const s = input.replace(/\\/g, '/');
  let prefix = '';
  let rest = s;
  let absolute = s.startsWith('/');
  const m = DRIVE.exec(s);
  if (m) {
    prefix = `${m[1].toUpperCase()}:`;
    rest = s.slice(2);
    absolute = true;
  } else if (s.startsWith('//')) {
    prefix = '/'; // UNC: keep the double slash
  }
  const out: string[] = [];
  for (const seg of rest.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length > 0 && out[out.length - 1] !== '..') out.pop();
      else if (!absolute) out.push('..');
    } else out.push(seg);
  }
  const body = out.join('/');
  if (prefix.endsWith(':')) return body ? `${prefix}/${body}` : `${prefix}/`;
  if (absolute) return `${prefix}/${body}`;
  return body || '.';
}

export function join(...parts: string[]): string {
  const filtered = parts.filter((p) => p.length > 0);
  return normalize(filtered.join('/'));
}

export function isRoot(p: string): boolean {
  const n = normalize(p);
  return n === '/' || /^[A-Za-z]:\/$/.test(n);
}

export function dirname(p: string): string {
  const n = normalize(p);
  if (isRoot(n)) return n;
  const i = n.lastIndexOf('/');
  if (i < 0) return '.';
  if (i === 0) return '/';
  const d = n.slice(0, i);
  return /^[A-Za-z]:$/.test(d) ? `${d}/` : d;
}

export function basename(p: string, ext?: string): string {
  const n = normalize(p);
  const b = n.slice(n.lastIndexOf('/') + 1);
  return ext && b.endsWith(ext) && b !== ext ? b.slice(0, -ext.length) : b;
}

/** Extension including the dot; dot-files (`.gitignore`) have no extension. */
export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i);
}

export function normalizeKey(p: string): string {
  let n = normalize(p).normalize('NFC');
  if (n.length > 1 && n.endsWith('/') && !isRoot(n)) n = n.slice(0, -1);
  return isWindowsPath(n) ? n.toLowerCase() : n;
}

/** True if `child` is inside `parent` (or equal when `inclusive`). */
export function isUnder(parent: string, child: string, inclusive = false): boolean {
  const pk = normalizeKey(parent);
  const ck = normalizeKey(child);
  if (pk === ck) return inclusive;
  const prefix = pk.endsWith('/') ? pk : `${pk}/`;
  return ck.startsWith(prefix);
}

export function relative(from: string, to: string): string {
  const f = normalize(from).split('/').filter(Boolean);
  const t = normalize(to).split('/').filter(Boolean);
  if (isWindowsPath(from) && f[0]?.toLowerCase() !== t[0]?.toLowerCase()) return normalize(to);
  const eq = (a: string, b: string): boolean => (isWindowsPath(from) ? a.toLowerCase() === b.toLowerCase() : a === b);
  let i = 0;
  while (i < f.length && i < t.length && eq(f[i], t[i])) i++;
  return [...f.slice(i).map(() => '..'), ...t.slice(i)].join('/');
}

function encodeSegments(path: string): string {
  return path.split('/').map((s, i) => (i === 1 && /^[A-Za-z]:$/.test(s) ? s : encodeURIComponent(s))).join('/');
}

/** `C:/Demo/نمونه.cs` → `file:///C:/Demo/%D9%86%D9%85...cs`. Every non-ASCII byte is percent-encoded. */
export function toFileUri(path: string): string {
  const n = normalize(path);
  if (/^[A-Za-z]:\//.test(n)) return `file://${encodeSegments(`/${n}`)}`;
  if (n.startsWith('//')) return `file:${encodeSegments(n)}`;
  return `file://${encodeSegments(n)}`;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function fromFileUri(uri: string): string {
  if (!uri.toLowerCase().startsWith('file:')) throw new Error(`Not a file URI: ${uri}`);
  let rest = uri.slice(5);
  if (rest.startsWith('//')) {
    rest = rest.slice(2);
    if (!rest.startsWith('/')) {
      // file://host/share/x → UNC
      return normalize(`//${safeDecode(rest)}`);
    }
  }
  const decoded = safeDecode(rest);
  const m = /^\/([A-Za-z]):(.*)$/.exec(decoded);
  return normalize(m ? `${m[1]}:${m[2]}` : decoded);
}
