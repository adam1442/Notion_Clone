/** Ring buffer (20 samples) of “open request → first frame” times in ms. Read it from DevTools: `__kkMenuPerf()`. */
const samples: number[] = [];

export function recordMenuOpen(t0: number): void {
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  samples.push(ms);
  if (samples.length > 20) samples.shift();
  try {
    performance.measure('menu-open', { start: t0, end: performance.now() });
  } catch {
    /* measure is best-effort */
  }
}

export const getMenuPerf = (): number[] => samples.slice();
(globalThis as unknown as { __kkMenuPerf?: () => number[] }).__kkMenuPerf = getMenuPerf;
