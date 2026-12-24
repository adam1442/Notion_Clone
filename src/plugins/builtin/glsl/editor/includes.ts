// `#include` lookup on the main thread. Workspace Trust: an untrusted folder can only include files inside itself,
// and no lookup ever leaves the allowed roots (`..` is resolved before the check).
import type { IncludeAnswer, WantedInclude } from './protocol';

export interface IncludeHost {
  workspaceRoot(): string | null;
  isTrusted(): boolean;
  includePaths(): string[];
  /** Null when the file does not exist or cannot be read as text. */
  read(path: string): Promise<string | null>;
}

/** Resolves `.` and `..`; null when the path climbs above its root. */
export function normalizePath(path: string): string | null {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '.' || (part === '' && out.length > 0)) continue;
    if (part === '..') {
      if (out.length <= 1) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

const isAbsolute = (p: string): boolean => /^([A-Za-z]:)?[\\/]/.test(p);
const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/'));
const inside = (path: string, root: string): boolean => path.toLowerCase().startsWith(`${root.toLowerCase().replace(/\/+$/, '')}/`);

export function candidates(host: IncludeHost, requester: string, path: string, kind: 'quote' | 'angle'): string[] {
  const root = host.workspaceRoot();
  const trusted = host.isTrusted();
  const extra = host
    .includePaths()
    .map((p) => (root ? p.replace(/\$\{workspaceFolder\}/g, root) : p))
    .map((p) => (isAbsolute(p) || !root ? p : `${root}/${p}`));
  const bases = [...(kind === 'quote' ? [dirOf(requester)] : []), ...(root ? [root] : []), ...extra];
  const own = dirOf(requester);
  const allowed = trusted ? [...(root ? [root] : [own]), own, ...extra] : [root ?? own];
  const allowedRoots = allowed.map(normalizePath).filter((p): p is string => p !== null);
  const tried = (isAbsolute(path) ? [path] : bases.map((b) => `${b}/${path}`)).map(normalizePath);
  return [...new Set(tried.filter((p): p is string => p !== null && allowedRoots.some((r) => inside(p, r))))];
}

export async function resolveIncludes(host: IncludeHost, wanted: readonly WantedInclude[]): Promise<IncludeAnswer[]> {
  return Promise.all(
    wanted.map(async (w): Promise<IncludeAnswer> => {
      for (const path of candidates(host, w.requester, w.path, w.kind)) {
        const text = await host.read(path).catch(() => null);
        if (text !== null) return { key: w.key, path, text };
      }
      return { key: w.key, path: null, text: null };
    }),
  );
}
