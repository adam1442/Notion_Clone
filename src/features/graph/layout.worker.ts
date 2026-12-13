import { createSimulation, SETTLED_ENERGY_PER_NODE, type Simulation } from '@/core/graph/layout';

/**
 * Runs the force simulation off the UI thread. Protocol:
 *  in:  { type: 'init', count, edges, settle } | { type: 'pause' } | { type: 'resume' }
 *  out: { type: 'frame', positions, settled }   (positions is transferred, never shared)
 * With `settle: true` (reduced motion) it computes the whole layout and posts ONE final frame.
 */
type In =
  | { type: 'init'; count: number; edges: [number, number][]; settle: boolean }
  | { type: 'pause' }
  | { type: 'resume' };

let sim: Simulation | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let paused = false;

function post(settled: boolean): void {
  if (!sim) return;
  const copy = new Float32Array(sim.positions);
  (self as unknown as Worker).postMessage({ type: 'frame', positions: copy, settled }, [copy.buffer]);
}

function loop(): void {
  timer = null;
  if (!sim || paused) return;
  let energy = 0;
  for (let i = 0; i < 2; i += 1) energy = sim.tick();
  const settled = energy < SETTLED_ENERGY_PER_NODE * Math.max(1, sim.count);
  post(settled);
  if (!settled) timer = setTimeout(loop, 16);
}

self.onmessage = (event: MessageEvent<In>) => {
  const message = event.data;
  if (message.type === 'init') {
    if (timer) clearTimeout(timer);
    sim = createSimulation(message.count, message.edges);
    paused = false;
    if (message.settle) {
      sim.settle();
      post(true);
    } else loop();
  } else if (message.type === 'pause') {
    paused = true;
    if (timer) clearTimeout(timer);
    timer = null;
  } else if (paused) {
    paused = false;
    loop();
  }
};
