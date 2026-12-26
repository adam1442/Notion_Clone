import type { CallTreeRow } from '../host/protocol';

/** Lazily loaded call tree (top-down or bottom-up). Pure data + async helpers that take the loader as a parameter. */

export interface TreeNode {
  row: CallTreeRow;
  parent: TreeNode | null;
  /** null = not loaded yet. */
  children: TreeNode[] | null;
  /** Number of children the host has in total (can exceed `children.length`). */
  childTotal: number;
  /** A last row "…and N more" instead of data. */
  more?: number;
}

export interface ChildPage { rows: readonly CallTreeRow[]; total: number }
export type ChildLoader = (parentId: number | null) => Promise<ChildPage>;

export const nodeId = (n: TreeNode): string => String(n.row.id);

export class CallTreeModel {
  roots: TreeNode[] = [];
  rootTotal = 0;
  readonly byId = new Map<number, TreeNode>();

  clear(): void { this.roots = []; this.rootTotal = 0; this.byId.clear(); }

  private make(row: CallTreeRow, parent: TreeNode | null): TreeNode {
    const n: TreeNode = { row, parent, children: null, childTotal: row.childCount };
    this.byId.set(row.id, n);
    return n;
  }

  private static moreNode(parent: TreeNode | null, rest: number): TreeNode {
    const row = { id: -(parent?.row.id ?? 0) - 1, parentId: parent?.row.id ?? null, childCount: 0 } as CallTreeRow;
    return { row, parent, children: null, childTotal: 0, more: rest };
  }

  setRoots(rows: readonly CallTreeRow[], total: number): void {
    this.clear();
    this.rootTotal = total;
    this.roots = rows.map((r) => this.make(r, null));
    if (total > rows.length) this.roots.push(CallTreeModel.moreNode(null, total - rows.length));
  }

  setChildren(parentId: number, rows: readonly CallTreeRow[], total: number): TreeNode | undefined {
    const parent = this.byId.get(parentId);
    if (!parent) return undefined;
    parent.childTotal = total;
    parent.children = rows.map((r) => this.make(r, parent));
    if (total > rows.length) parent.children.push(CallTreeModel.moreNode(parent, total - rows.length));
    return parent;
  }

  /** Root → node. */
  breadcrumb(id: number): TreeNode[] {
    const path: TreeNode[] = [];
    for (let n = this.byId.get(id) ?? null; n; n = n.parent) path.push(n);
    return path.reverse();
  }

  /** Share of the parent's time (roots: of the whole recording). */
  percentOfParent(n: TreeNode): number {
    if (!n.parent) return n.row.percentOfTotal;
    const p = n.parent.row.inclusiveMs;
    return p > 0 ? Math.min(100, (n.row.inclusiveMs / p) * 100) : 0;
  }
}

/** Loads `parentId`'s children into the model unless they are there; returns them. */
export async function ensureChildren(model: CallTreeModel, parentId: number | null, load: ChildLoader): Promise<TreeNode[]> {
  if (parentId === null) {
    if (model.roots.length === 0) { const p = await load(null); model.setRoots(p.rows, p.total); }
    return model.roots;
  }
  const node = model.byId.get(parentId);
  if (!node) return [];
  if (node.children === null) { const p = await load(parentId); model.setChildren(parentId, p.rows, p.total); }
  return node.children ?? [];
}

/**
 * "Expand hot path": `chain` is the heaviest chain (root → leaf) from the host. Makes sure every level is loaded, so siblings are
 * present too, and returns the ids to expand and the leaf to select.
 */
export async function expandHotPath(model: CallTreeModel, chain: readonly CallTreeRow[], load: ChildLoader): Promise<{ expand: string[]; leaf: string | null }> {
  const expand: string[] = [];
  for (let i = 0; i < chain.length; i++) {
    await ensureChildren(model, i === 0 ? null : chain[i - 1]!.id, load);
    if (i > 0) expand.push(String(chain[i - 1]!.id));
  }
  const leaf = chain[chain.length - 1];
  return { expand, leaf: leaf && model.byId.has(leaf.id) ? String(leaf.id) : null };
}

/** `*` on a node: expand everything below it, breadth first, loading at most `limit` nodes. Returns the ids to expand. */
export async function expandBounded(model: CallTreeModel, startId: number, load: ChildLoader, limit = 200): Promise<string[]> {
  const expand: string[] = [];
  let loaded = 0;
  const queue: number[] = [startId];
  while (queue.length > 0 && loaded < limit) {
    const id = queue.shift()!;
    const node = model.byId.get(id);
    if (!node || node.more !== undefined || node.row.childCount === 0) continue;
    const kids = await ensureChildren(model, id, load);
    expand.push(String(id));
    loaded += kids.length;
    for (const k of kids) if (k.more === undefined && k.row.childCount > 0) queue.push(k.row.id);
  }
  return expand;
}
