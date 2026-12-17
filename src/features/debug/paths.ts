import { normalize, normalizeKey } from '@/platform/path';

/** Strip Windows extended-length prefixes before handing paths to the editor. */
export function fromAdapterPath(path: string): string {
  let p = path.replace(/\\/g, '/');
  if (/^\/\/\?\/UNC\//i.test(p)) p = `//${p.slice(8)}`;
  else if (p.startsWith('//?/')) p = p.slice(4);
  return normalize(p);
}
export function toAdapterPath(path: string): string {
  const p = fromAdapterPath(path);
  return /^(?:[a-z]:\/|\/\/)/i.test(p) ? p.replace(/\//g, '\\') : p;
}
export function debugPathKey(path: string): string { return normalizeKey(fromAdapterPath(path)); }
