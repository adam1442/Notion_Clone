/** Coalesces ResizeObserver callbacks to one call per animation frame (avoids layout thrash and “loop limit exceeded”). */
export function rafCoalesce(fn: () => void): () => void {
  let raf = 0;
  return () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try { fn(); } catch { /* the observed element may be gone */ }
    });
  };
}
