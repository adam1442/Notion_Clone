/**
 * Small layered graph layout for the ProjectReference graph (no external libraries):
 * Tarjan SCC (cycle detection) → longest-path layering on the DAG without intra-SCC edges → barycenter ordering → coordinates.
 */
export interface GraphInput { id: string; name: string; path: string; kind: string; tfms: string[]; refs: string[] }
export interface GNode extends GraphInput {
  layer: number; order: number; x: number; y: number; w: number; h: number;
  inCycle: boolean; direct: number; transitive: number; dependents: number;
}
export interface GEdge { from: string; to: string; cycle: boolean }
export interface Graph { nodes: GNode[]; edges: GEdge[]; cycles: string[][]; width: number; height: number }

export const NODE_H = 46;
const GAP_X = 36;
const GAP_Y = 64;
const PAD = 24;

/** Strongly connected components (iterative Tarjan). Components of size > 1 or with a self-loop are cycles. */
export function findCycles(ids: string[], adj: Map<string, string[]>): string[][] {
  let counter = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const on = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  for (const root of ids) {
    if (index.has(root)) continue;
    const work: { v: string; i: number }[] = [{ v: root, i: 0 }];
    index.set(root, counter); low.set(root, counter); counter++; stack.push(root); on.add(root);
    while (work.length) {
      const f = work[work.length - 1];
      const next = adj.get(f.v) ?? [];
      if (f.i < next.length) {
        const w = next[f.i++];
        if (!index.has(w)) {
          index.set(w, counter); low.set(w, counter); counter++; stack.push(w); on.add(w);
          work.push({ v: w, i: 0 });
        } else if (on.has(w)) low.set(f.v, Math.min(low.get(f.v) as number, index.get(w) as number));
      } else {
        work.pop();
        const parent = work[work.length - 1];
        if (parent) low.set(parent.v, Math.min(low.get(parent.v) as number, low.get(f.v) as number));
        if (low.get(f.v) === index.get(f.v)) {
          const comp: string[] = [];
          let w: string;
          do { w = stack.pop() as string; on.delete(w); comp.push(w); } while (w !== f.v);
          if (comp.length > 1 || (adj.get(f.v) ?? []).includes(f.v)) out.push(comp.reverse());
        }
      }
    }
  }
  return out;
}

function reach(start: string, adj: Map<string, string[]>): number {
  const seen = new Set<string>([start]);
  const q = [start];
  while (q.length) for (const n of adj.get(q.pop() as string) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
  return seen.size - 1;
}

const crossings = (order: Map<string, number>, edges: GEdge[], layerOf: Map<string, number>): number => {
  let c = 0;
  const e = edges.filter((x) => !x.cycle);
  for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
    const a = e[i]; const b = e[j];
    if (layerOf.get(a.from) !== layerOf.get(b.from) || layerOf.get(a.to) !== layerOf.get(b.to)) continue;
    if (((order.get(a.from) as number) - (order.get(b.from) as number)) * ((order.get(a.to) as number) - (order.get(b.to) as number)) < 0) c++;
  }
  return c;
};

export function buildGraph(input: GraphInput[]): Graph {
  const byId = new Map(input.map((n) => [n.id, n]));
  const ids = input.map((n) => n.id);
  const adj = new Map<string, string[]>(input.map((n) => [n.id, [...new Set(n.refs.filter((r) => byId.has(r)))]]));
  const rev = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const [a, list] of adj) for (const b of list) rev.get(b)?.push(a);

  const cycles = findCycles(ids, adj);
  const comp = new Map<string, number>();
  cycles.forEach((c, i) => c.forEach((n) => comp.set(n, i)));
  const edges: GEdge[] = [];
  for (const [a, list] of adj) for (const b of list) edges.push({ from: a, to: b, cycle: comp.has(a) && comp.get(a) === comp.get(b) });

  // Longest path from the top (projects nothing depends on) over acyclic edges only.
  const memo = new Map<string, number>();
  const layerOf = (n: string, guard = 0): number => {
    const hit = memo.get(n);
    if (hit !== undefined) return hit;
    if (guard > ids.length + 2) return 0;
    let l = 0;
    for (const d of rev.get(n) ?? []) if (!(comp.has(n) && comp.get(n) === comp.get(d))) l = Math.max(l, layerOf(d, guard + 1) + 1);
    memo.set(n, l);
    return l;
  };
  ids.forEach((i) => layerOf(i));
  const layers: string[][] = [];
  for (const id of [...ids].sort((a, b) => (byId.get(a)?.name ?? '').localeCompare(byId.get(b)?.name ?? ''))) {
    const l = memo.get(id) as number;
    (layers[l] ??= []).push(id);
  }
  for (let i = 0; i < layers.length; i++) layers[i] ??= [];

  // Barycenter sweeps (down then up) – a few passes are enough for solution-sized graphs.
  const pos = new Map<string, number>();
  const reindex = (): void => layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
  reindex();
  const nb = (id: string, dir: 'up' | 'down'): string[] => (dir === 'up' ? rev : adj).get(id)?.filter((n) => memo.get(n) === (memo.get(id) as number) + (dir === 'up' ? -1 : 1)) ?? [];
  const sweep = (from: number, to: number, step: number, dir: 'up' | 'down'): void => {
    for (let l = from; l !== to; l += step) {
      const bary = new Map<string, number>();
      for (const id of layers[l]) {
        const n = nb(id, dir);
        bary.set(id, n.length ? n.reduce((s, x) => s + (pos.get(x) as number), 0) / n.length : (pos.get(id) as number));
      }
      layers[l].sort((a, b) => (bary.get(a) as number) - (bary.get(b) as number) || (pos.get(a) as number) - (pos.get(b) as number));
      layers[l].forEach((id, i) => pos.set(id, i));
    }
  };
  let best = crossings(pos, edges, memo);
  for (let pass = 0; pass < 4 && best > 0; pass++) {
    sweep(1, layers.length, 1, 'up');
    sweep(layers.length - 2, -1, -1, 'down');
    best = crossings(pos, edges, memo);
  }

  const width = (id: string): number => Math.max(130, Math.min(260, (byId.get(id)?.name.length ?? 8) * 7.2 + 24));
  const rowW = layers.map((l) => l.reduce((s, id) => s + width(id) + GAP_X, -GAP_X));
  const maxW = Math.max(0, ...rowW);
  const nodes: GNode[] = [];
  layers.forEach((l, li) => {
    let x = PAD + (maxW - rowW[li]) / 2;
    l.forEach((id, oi) => {
      const n = byId.get(id) as GraphInput;
      const w = width(id);
      nodes.push({ ...n, layer: li, order: oi, x, y: PAD + li * (NODE_H + GAP_Y), w, h: NODE_H, inCycle: comp.has(id), direct: adj.get(id)?.length ?? 0, transitive: reach(id, adj), dependents: rev.get(id)?.length ?? 0 });
      x += w + GAP_X;
    });
  });
  return { nodes, edges, cycles, width: maxW + PAD * 2, height: PAD * 2 + Math.max(1, layers.length) * (NODE_H + GAP_Y) - GAP_Y };
}
