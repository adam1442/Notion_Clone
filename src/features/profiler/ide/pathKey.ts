/**
 * Path normalisation shared by the editor overlay, the Explorer decorations and the source resolver.
 * Tiny on purpose: it is reachable from the main bundle.
 */
export function normalizePath(input: string): string {
  let s = input.trim();
  if (s.startsWith('\\\\?\\UNC\\')) s = `\\\\${s.slice(8)}`;
  else if (s.startsWith('\\\\?\\') || s.startsWith('//?/')) s = s.slice(4);
  s = s.replace(/\\/g, '/').normalize('NFC');
  const unc = s.startsWith('//');
  s = s.replace(/\/{2,}/g, '/');
  if (unc) s = `/${s}`;
  s = s.replace(/^([a-z]):/, (_m, d: string) => `${d.toUpperCase()}:`);
  const out: string[] = [];
  const parts = s.split('/');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === '.' && i > 0) continue;
    if (p === '..' && out.length > 1 && out[out.length - 1] !== '..') { out.pop(); continue; }
    out.push(p);
  }
  s = out.join('/');
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

/** Case-insensitive key (Windows file systems), forward slashes, NFC. */
export const fileKey = (p: string): string => normalizePath(p).toLowerCase();

export const segmentsOf = (p: string): string[] => normalizePath(p).split('/').filter(Boolean);
