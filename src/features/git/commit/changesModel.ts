import type { FileChange } from '../types';
import type { GroupBy } from './commitStore';

export interface CNode {
  id: string;
  kind: 'group' | 'dir' | 'file';
  label: string;
  change?: FileChange;
  children?: CNode[];
  /** All file changes below (or the file itself) — drives tri-state checkboxes and counts. */
  files: FileChange[];
  tone?: 'conflict';
}

interface Dir {
  name: string;
  dirs: Map<string, Dir>;
  files: FileChange[];
}

function toNodes(d: Dir, prefix: string): CNode[] {
  const out: CNode[] = [];
  const dirs = [...d.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const sub of dirs) {
    // compress single-child directory chains: a/b/c
    let cur = sub;
    let label = sub.name;
    while (cur.files.length === 0 && cur.dirs.size === 1) {
      const next = [...cur.dirs.values()][0];
      if (!next) break;
      label += `/${next.name}`;
      cur = next;
    }
    const id = `${prefix}d:${label}@${sub.name}`;
    const children = toNodes(cur, `${id}/`);
    const files = children.flatMap((c) => c.files);
    out.push({ id, kind: 'dir', label, children, files });
  }
  for (const f of [...d.files].sort((a, b) => a.path.localeCompare(b.path))) out.push({ id: `${prefix}f:${f.path}`, kind: 'file', label: f.path.slice(f.path.lastIndexOf('/') + 1), change: f, files: [f] });
  return out;
}

function tree(files: FileChange[], prefix: string, groupBy: GroupBy): CNode[] {
  if (groupBy === 'none') return [...files].sort((a, b) => a.path.localeCompare(b.path)).map((f) => ({ id: `${prefix}f:${f.path}`, kind: 'file' as const, label: f.path, change: f, files: [f] }));
  const root: Dir = { name: '', dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let cur = root;
    for (const p of parts.slice(0, -1)) {
      let n = cur.dirs.get(p);
      if (!n) {
        n = { name: p, dirs: new Map(), files: [] };
        cur.dirs.set(p, n);
      }
      cur = n;
    }
    cur.files.push(f);
  }
  return toNodes(root, prefix);
}

/** Changes tree: Conflicts (red) / Changes / Unversioned Files. Ignored entries are never shown. */
export function buildChangeTree(changes: readonly FileChange[], groupBy: GroupBy): CNode[] {
  const conflicts = changes.filter((c) => c.kind === 'conflicted');
  const tracked = changes.filter((c) => c.kind !== 'conflicted' && c.kind !== 'untracked' && c.kind !== 'ignored');
  const untracked = changes.filter((c) => c.kind === 'untracked');
  const out: CNode[] = [];
  const group = (id: string, label: string, files: FileChange[], tone?: 'conflict'): void => {
    if (files.length > 0) out.push({ id, kind: 'group', label, children: tree(files, `${id}/`, groupBy), files, tone });
  };
  group('g:conflicts', 'Conflicts', conflicts, 'conflict');
  group('g:changes', 'Changes', tracked);
  group('g:untracked', 'Unversioned Files', untracked);
  return out;
}

export const getNodeId = (n: CNode): string => n.id;
export const getNodeChildren = (n: CNode): readonly CNode[] | undefined => n.children;

/** Ids of all expandable nodes (groups and directories). */
export function expandableIds(roots: readonly CNode[]): string[] {
  const out: string[] = [];
  const walk = (n: CNode): void => {
    if (n.kind !== 'file') out.push(n.id);
    n.children?.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}
