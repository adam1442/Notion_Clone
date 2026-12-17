import { registerDecorationProvider, type Decoration } from '@/features/explorer/decorations';
import { dirname, normalizeKey } from '@/platform/path';
import { gitEvents, useGit } from './controller';
import type { StatusResult } from './types';
import { absPath, statusBadge, statusColor } from './utils';

/**
 * Explorer/tab decorations. The path → decoration map is rebuilt once per status refresh (lazily, on first lookup) and
 * ancestors are aggregated in the same pass, so `decorate()` is an O(1) Map lookup.
 */
let built: StatusResult | null = null;
let builtRoot: string | null = null;
let map = new Map<string, Decoration>();

function rebuild(status: StatusResult | null, root: string | null): void {
  built = status;
  builtRoot = root;
  map = new Map();
  if (!status || !root) return;
  const rootKey = normalizeKey(root);
  for (const c of status.changes) {
    const abs = absPath(root, c.path);
    const color = statusColor(c.kind);
    map.set(normalizeKey(abs), { color, badge: statusBadge(c.kind), tooltip: c.kind === 'conflicted' ? 'Merge conflict' : c.kind });
    if (c.kind === 'ignored') continue;
    let dir = dirname(abs);
    for (let i = 0; i < 40; i++) {
      const k = normalizeKey(dir);
      if (k === rootKey || k.length < rootKey.length) break;
      const prev = map.get(k);
      if (!prev || (color === 'conflict' && prev.color !== 'conflict')) map.set(k, { color: color === 'conflict' ? 'conflict' : 'modified' });
      dir = dirname(dir);
    }
  }
}

export function gitDecorationFor(path: string): Decoration | undefined {
  const { status, root } = useGit.getState();
  if (status !== built || root !== builtRoot) rebuild(status, root);
  return map.get(normalizeKey(path));
}

export function registerGitDecorations(): void {
  registerDecorationProvider({ id: 'git', decorate: gitDecorationFor, onDidChange: (cb) => gitEvents.status.event(cb) });
}
