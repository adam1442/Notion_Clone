import {
  INITIAL_PERF_GUARD,
  PERF_WINDOW_FRAMES,
  evaluatePerfWindow,
  type GlassMode,
  type PerfGuardState,
} from '@/core/lib/glass';

/**
 * Lightweight frame-time sampler. It only runs rAF while measuring: 120 frames after first paint,
 * then again for 120 frames whenever the user scrolls or drags. The decision logic is pure
 * (`core/lib/glass.ts`); this file only gathers frame times.
 */
const WARMUP_FRAMES = 20;
/** Gaps longer than this are a throttled/hidden tab, not rendering cost. */
const MAX_PLAUSIBLE_MS = 250;

export function startPerfGuard(getMode: () => GlassMode, onDowngrade: () => void): () => void {
  let state: PerfGuardState = INITIAL_PERF_GUARD;
  let running = false;
  let raf = 0;
  let last = 0;
  let skip = 0;
  let times: number[] = [];

  const finish = (): void => {
    running = false;
    const verdict = evaluatePerfWindow(state, times, getMode());
    state = verdict.state;
    times = [];
    if (verdict.downgrade) onDowngrade();
  };

  const tick = (now: number): void => {
    if (last && !document.hidden) {
      const delta = now - last;
      if (skip > 0) skip -= 1;
      else if (delta < MAX_PLAUSIBLE_MS) times.push(delta);
    }
    last = now;
    if (times.length >= PERF_WINDOW_FRAMES) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };

  const measure = (): void => {
    if (running || state.spent || getMode() === 'off') return;
    running = true;
    last = 0;
    skip = WARMUP_FRAMES;
    times = [];
    raf = requestAnimationFrame(tick);
  };

  const onActivity = (): void => measure();
  const idle = window.setTimeout(measure, 800);
  document.addEventListener('scroll', onActivity, { capture: true, passive: true });
  document.addEventListener('pointerdown', onActivity, { capture: true, passive: true });

  return () => {
    window.clearTimeout(idle);
    cancelAnimationFrame(raf);
    running = false;
    document.removeEventListener('scroll', onActivity, { capture: true });
    document.removeEventListener('pointerdown', onActivity, { capture: true });
  };
}
