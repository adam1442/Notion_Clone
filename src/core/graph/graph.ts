import type { DatabaseMeta } from '../model/database';
import type { ID, Page } from '../model/types';
import { relationIds } from '../relations/edges';

/**
 * Workspace graph model (phase 6A). Pure TS. Nodes are live pages, databases and connected rows;
 * edges are @-mention links (directed) and relation values (collapsed to one undirected edge per
 * pair, so a two-way relation is not drawn twice).
 */
export type GraphNodeType = 'page' | 'database' | 'row';
export type GraphEdgeKind = 'link' | 'relation';

export interface GraphNode {
  id: ID;
  title: string;
  type: GraphNodeType;
  /** Option names of the row's multi-select properties (used by the tag filter). */
  tags: string[];
}

export interface GraphEdge {
  source: ID;
  target: ID;
  kind: GraphEdgeKind;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphWorld {
  pages: Readonly<Record<ID, Page>>;
  metas: Readonly<Record<ID, DatabaseMeta>>;
  /** Source page id -> pages it mentions (the backlinks index). */
  outgoing: Readonly<Record<ID, readonly ID[]>>;
}

function tagsOf(page: Page, meta: DatabaseMeta | undefined): string[] {
  if (!meta) return [];
  const out: string[] = [];
  for (const prop of meta.properties) {
    if (prop.type !== 'multiSelect') continue;
    const value = page.props[prop.id];
    if (!Array.isArray(value)) continue;
    for (const id of value) {
      const name = prop.options?.find((o) => o.id === id)?.name;
      if (name) out.push(name);
    }
  }
  return out;
}

export function buildGraph(world: GraphWorld): Graph {
  const live = (id: ID): Page | undefined => {
    const page = world.pages[id];
    return page && page.archivedAt === null ? page : undefined;
  };
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const push = (source: ID, target: ID, kind: GraphEdgeKind): void => {
    if (source === target || !live(source) || !live(target)) return;
    const key = kind === 'relation' ? `r|${[source, target].sort().join('|')}` : `l|${source}|${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ source, target, kind });
  };
  for (const [source, targets] of Object.entries(world.outgoing)) {
    for (const target of targets) push(source, target, 'link');
  }
  for (const page of Object.values(world.pages)) {
    if (page.archivedAt !== null || page.parentId === null) continue;
    const meta = world.metas[page.parentId];
    if (!meta) continue;
    for (const prop of meta.properties) {
      if (prop.type !== 'relation') continue;
      for (const target of relationIds(page, prop.id)) push(page.id, target, 'relation');
    }
  }
  const connected = new Set<ID>();
  for (const e of edges) {
    connected.add(e.source);
    connected.add(e.target);
  }
  const nodes: GraphNode[] = [];
  for (const page of Object.values(world.pages)) {
    if (page.archivedAt !== null) continue;
    const parentMeta = page.parentId ? world.metas[page.parentId] : undefined;
    const isRow = parentMeta !== undefined || world.pages[page.parentId ?? '']?.kind === 'database';
    if (isRow && !connected.has(page.id)) continue; // unconnected rows would drown the graph
    nodes.push({
      id: page.id,
      title: page.title,
      type: page.kind === 'database' ? 'database' : isRow ? 'row' : 'page',
      tags: isRow ? tagsOf(page, parentMeta) : [],
    });
  }
  return { nodes, edges };
}

export interface GraphFilter {
  types: ReadonlySet<GraphNodeType>;
  tag: string | null;
}

/** `alwaysKeep` (the local graph's centre) survives the filters so the view never loses its anchor. */
export function filterGraph(graph: Graph, filter: GraphFilter, alwaysKeep?: ID): Graph {
  const keep = new Set<ID>();
  const nodes = graph.nodes.filter((n) => {
    const ok =
      n.id === alwaysKeep ||
      (filter.types.has(n.type) && (filter.tag === null || n.tags.includes(filter.tag)));
    if (ok) keep.add(n.id);
    return ok;
  });
  return { nodes, edges: graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target)) };
}

export function adjacency(graph: Graph): Map<ID, Set<ID>> {
  const map = new Map<ID, Set<ID>>();
  for (const n of graph.nodes) map.set(n.id, new Set());
  for (const e of graph.edges) {
    map.get(e.source)?.add(e.target);
    map.get(e.target)?.add(e.source);
  }
  return map;
}

/** Breadth-first neighbourhood of `centerId` up to `depth` hops (distance per node included). */
export function neighbourhood(graph: Graph, centerId: ID, depth: number): Map<ID, number> {
  const adj = adjacency(graph);
  const dist = new Map<ID, number>();
  if (!adj.has(centerId)) return dist;
  dist.set(centerId, 0);
  let frontier = [centerId];
  for (let d = 1; d <= depth; d += 1) {
    const next: ID[] = [];
    for (const id of frontier) {
      for (const other of adj.get(id) ?? []) {
        if (!dist.has(other)) {
          dist.set(other, d);
          next.push(other);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

export function localGraph(graph: Graph, centerId: ID, depth: number): Graph {
  const dist = neighbourhood(graph, centerId, depth);
  return {
    nodes: graph.nodes.filter((n) => dist.has(n.id)),
    edges: graph.edges.filter((e) => dist.has(e.source) && dist.has(e.target)),
  };
}

export interface Connections {
  links: GraphNode[];
  backlinks: GraphNode[];
  relations: GraphNode[];
}

/** Everything connected to one node, grouped the way the accessible list presents it. */
export function connectionsOf(graph: Graph, id: ID): Connections {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out: Connections = { links: [], backlinks: [], relations: [] };
  const add = (list: GraphNode[], other: ID): void => {
    const node = byId.get(other);
    if (node && !list.includes(node)) list.push(node);
  };
  for (const e of graph.edges) {
    if (e.kind === 'link') {
      if (e.source === id) add(out.links, e.target);
      else if (e.target === id) add(out.backlinks, e.source);
    } else if (e.source === id) add(out.relations, e.target);
    else if (e.target === id) add(out.relations, e.source);
  }
  return out;
}

export function degreeMap(graph: Graph): Map<ID, number> {
  const out = new Map<ID, number>();
  for (const e of graph.edges) {
    out.set(e.source, (out.get(e.source) ?? 0) + 1);
    out.set(e.target, (out.get(e.target) ?? 0) + 1);
  }
  return out;
}
