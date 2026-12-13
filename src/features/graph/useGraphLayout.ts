import { useEffect, useRef } from 'react';
import { createSimulation } from '@/core/graph/layout';
import LayoutWorker from './layout.worker?worker&inline';

interface Frame {
  positions: Float32Array;
  settled: boolean;
}

/**
 * Drives the force layout in a worker and reports each frame through `onFrame` (never through React
 * state: 30 re-renders per second of a canvas host would be wasted work). With `reduced` motion the
 * worker computes the final layout once. Without Worker support (tests, locked-down browsers) the
 * same simulation settles synchronously.
 */
export function useGraphLayout(
  layoutKey: string,
  count: number,
  edges: readonly (readonly [number, number])[],
  options: { reduced: boolean; paused: boolean },
  onFrame: (frame: Frame) => void,
): void {
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;
  const workerRef = useRef<Worker | null>(null);
  const pausedRef = useRef(options.paused);
  pausedRef.current = options.paused;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;

  useEffect(() => {
    if (count === 0) {
      frameRef.current({ positions: new Float32Array(0), settled: true });
      return undefined;
    }
    const pairs = edgesRef.current.map(([a, b]) => [a, b] as [number, number]);
    if (typeof Worker === 'undefined') {
      const sim = createSimulation(count, pairs);
      sim.settle();
      frameRef.current({ positions: sim.positions, settled: true });
      return undefined;
    }
    const worker = new LayoutWorker();
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ type: 'frame' } & Frame>) => frameRef.current(event.data);
    worker.postMessage({ type: 'init', count, edges: pairs, settle: options.reduced });
    if (pausedRef.current && !options.reduced) worker.postMessage({ type: 'pause' });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
    // The layout restarts only when the graph itself (key) or the motion preference changes.
  }, [layoutKey, count, options.reduced]);

  useEffect(() => {
    workerRef.current?.postMessage({ type: options.paused ? 'pause' : 'resume' });
  }, [options.paused]);
}
