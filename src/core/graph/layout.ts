/**
 * Force-directed layout, hand-rolled (ADR-0009). Why not d3-force: the model needs only four
 * forces; a spatial-hash repulsion keeps a tick near O(n) for the typical sparse workspace graph, the
 * code is ~100 lines with no dependency (bundle budget), and it is deterministic (no Math.random:
 * the start layout is a phyllotaxis spiral), which makes the reduced-motion "static layout" and the
 * unit tests reproducible.
 */
export interface Simulation {
  readonly count: number;
  /** Interleaved x,y of every node. */
  readonly positions: Float32Array;
  /** Advances one step; returns the kinetic energy (sum of |velocity|). */
  tick: () => number;
  /** Runs until the energy settles (or `maxTicks`). Used for the static layout. */
  settle: (maxTicks?: number) => void;
}

const REPULSION_RADIUS = 110;
const SPRING_LENGTH = 70;
const SPRING_K = 0.04;
const REPULSION_K = 900;
const GRAVITY = 0.012;
const DAMPING = 0.82;
const MAX_STEP = 24;
export const SETTLED_ENERGY_PER_NODE = 0.02;

export function createSimulation(count: number, edges: readonly (readonly [number, number])[]): Simulation {
  const positions = new Float32Array(count * 2);
  const velocity = new Float32Array(count * 2);
  const golden = 2.399963229728653;
  for (let i = 0; i < count; i += 1) {
    const radius = 28 * Math.sqrt(i + 0.5);
    positions[i * 2] = radius * Math.cos(i * golden);
    positions[i * 2 + 1] = radius * Math.sin(i * golden);
  }
  const force = new Float32Array(count * 2);

  const tick = (): number => {
    force.fill(0);
    // Repulsion through a spatial hash: only nodes in the 3x3 neighbouring cells interact.
    const cells = new Map<number, number[]>();
    const key = (cx: number, cy: number): number => cx * 73_856_093 + cy * 19_349_663;
    for (let i = 0; i < count; i += 1) {
      const cx = Math.floor((positions[i * 2] as number) / REPULSION_RADIUS);
      const cy = Math.floor((positions[i * 2 + 1] as number) / REPULSION_RADIUS);
      const k = key(cx, cy);
      const bucket = cells.get(k);
      if (bucket) bucket.push(i);
      else cells.set(k, [i]);
    }
    for (let i = 0; i < count; i += 1) {
      const xi = positions[i * 2] as number;
      const yi = positions[i * 2 + 1] as number;
      const cx = Math.floor(xi / REPULSION_RADIUS);
      const cy = Math.floor(yi / REPULSION_RADIUS);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          const bucket = cells.get(key(cx + dx, cy + dy));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            let rx = xi - (positions[j * 2] as number);
            let ry = yi - (positions[j * 2 + 1] as number);
            let d2 = rx * rx + ry * ry;
            if (d2 > REPULSION_RADIUS * REPULSION_RADIUS) continue;
            if (d2 < 1) {
              // Exactly overlapping nodes get a deterministic nudge apart.
              rx = ((i * 7 + j) % 5) - 2 || 1;
              ry = ((i + j * 3) % 5) - 2 || 1;
              d2 = rx * rx + ry * ry;
            }
            const f = REPULSION_K / d2;
            const d = Math.sqrt(d2);
            force[i * 2] = (force[i * 2] as number) + (rx / d) * f;
            force[i * 2 + 1] = (force[i * 2 + 1] as number) + (ry / d) * f;
            force[j * 2] = (force[j * 2] as number) - (rx / d) * f;
            force[j * 2 + 1] = (force[j * 2 + 1] as number) - (ry / d) * f;
          }
        }
      }
    }
    for (const [a, b] of edges) {
      const rx = (positions[b * 2] as number) - (positions[a * 2] as number);
      const ry = (positions[b * 2 + 1] as number) - (positions[a * 2 + 1] as number);
      const d = Math.sqrt(rx * rx + ry * ry) || 1;
      const f = (d - SPRING_LENGTH) * SPRING_K;
      force[a * 2] = (force[a * 2] as number) + (rx / d) * f;
      force[a * 2 + 1] = (force[a * 2 + 1] as number) + (ry / d) * f;
      force[b * 2] = (force[b * 2] as number) - (rx / d) * f;
      force[b * 2 + 1] = (force[b * 2 + 1] as number) - (ry / d) * f;
    }
    let energy = 0;
    for (let i = 0; i < count * 2; i += 1) {
      const f = (force[i] as number) - (positions[i] as number) * GRAVITY;
      let v = ((velocity[i] as number) + f) * DAMPING;
      v = Math.max(-MAX_STEP, Math.min(MAX_STEP, v));
      velocity[i] = v;
      positions[i] = (positions[i] as number) + v;
      energy += Math.abs(v);
    }
    return energy;
  };

  return {
    count,
    positions,
    tick,
    settle: (maxTicks = 300) => {
      for (let i = 0; i < maxTicks; i += 1) {
        if (tick() < SETTLED_ENERGY_PER_NODE * Math.max(1, count)) break;
      }
    },
  };
}

export function edgesToIndexPairs(
  ids: readonly string[],
  edges: readonly { source: string; target: string }[],
): [number, number][] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const out: [number, number][] = [];
  for (const e of edges) {
    const a = index.get(e.source);
    const b = index.get(e.target);
    if (a !== undefined && b !== undefined) out.push([a, b]);
  }
  return out;
}
