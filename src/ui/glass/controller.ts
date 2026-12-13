import { lensSpec } from '@/core/lib/glass';
import { acquireLens, clearLenses, releaseLens } from './filterRegistry';

/**
 * Imperative glass behaviours that must not go through React state (rule: no global re-render):
 *  - refraction: assigns `--glass-lens: url(#id)` to every `.glass` element, sized by ResizeObserver
 *  - pointer light: one rAF-throttled pointermove listener writes `--lx/--ly` on the hovered surface only
 *  - origin-aware morph: sheets that open record where the user last pointed (transform-origin)
 * Elements are discovered by a MutationObserver so Radix portals work with just the `.glass` class.
 */
export interface ControllerOptions {
  lens: boolean;
  pointerLight: boolean;
}

const SURFACE = '.glass';
const MAX_FULL_SURFACES = 6;

let lastPoint: { x: number; y: number } | null = null;

function trackPoint(event: PointerEvent | MouseEvent): void {
  lastPoint = { x: event.clientX, y: event.clientY };
}

function trackKeyboardOrigin(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) {
    const rect = active.getBoundingClientRect();
    lastPoint = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
}

function parseRadius(el: HTMLElement): number {
  const value = Number.parseFloat(getComputedStyle(el).borderStartStartRadius);
  return Number.isFinite(value) ? value : 0;
}

export function startGlassController(options: ControllerOptions): () => void {
  const tracked = new Map<HTMLElement, string | null>();
  const resizeObserver = options.lens
    ? new ResizeObserver((entries) => {
        for (const entry of entries) applyLens(entry.target as HTMLElement);
      })
    : null;

  function applyLens(el: HTMLElement): void {
    if (!resizeObserver) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const spec = lensSpec(rect.width, rect.height, parseRadius(el));
    const id = acquireLens(spec);
    const previous = tracked.get(el) ?? null;
    if (previous === id) {
      releaseLens(id);
      return;
    }
    if (previous) releaseLens(previous);
    tracked.set(el, id);
    el.style.setProperty('--glass-lens', `url(#${id})`);
    el.dataset['lens'] = '';
  }

  function attach(el: HTMLElement): void {
    if (tracked.has(el)) return;
    tracked.set(el, null);
    resizeObserver?.observe(el);
    if (el.hasAttribute('data-glass-sheet') && lastPoint) {
      const rect = el.getBoundingClientRect();
      const x = Math.min(Math.max(lastPoint.x - rect.left, -400), rect.width + 400);
      const y = Math.min(Math.max(lastPoint.y - rect.top, -400), rect.height + 400);
      el.style.transformOrigin = `${Math.round(x)}px ${Math.round(y)}px`;
    }
  }

  function detach(el: HTMLElement): void {
    const id = tracked.get(el);
    if (id) releaseLens(id);
    resizeObserver?.unobserve(el);
    tracked.delete(el);
  }

  function scan(root: ParentNode): void {
    if (root instanceof HTMLElement && root.matches(SURFACE)) attach(root);
    root.querySelectorAll<HTMLElement>(SURFACE).forEach(attach);
    if (import.meta.env.DEV && options.lens && tracked.size > MAX_FULL_SURFACES) {
      console.warn(
        `[glass] ${tracked.size} simultaneous glass surfaces (budget ${MAX_FULL_SURFACES}); prefer one larger surface.`,
      );
    }
  }

  const mutation = new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) scan(node);
      });
      record.removedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        for (const el of [...tracked.keys()]) {
          if (!el.isConnected && (el === node || node.contains(el))) detach(el);
        }
      });
    }
  });

  scan(document);
  mutation.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('pointerdown', trackPoint, { capture: true, passive: true });
  document.addEventListener('keydown', trackKeyboardOrigin, { capture: true, passive: true });

  // Pointer light: one listener, one rAF per frame, writes to the single hovered surface.
  let frame = 0;
  let pending: PointerEvent | null = null;
  let lit: HTMLElement | null = null;
  const paintLight = (): void => {
    frame = 0;
    const event = pending;
    pending = null;
    if (!event) return;
    const target =
      event.target instanceof Element ? event.target.closest<HTMLElement>(SURFACE) : null;
    if (lit && lit !== target) lit.style.removeProperty('--glass-lit');
    lit = target;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--lx', `${Math.round(event.clientX - rect.left)}px`);
    target.style.setProperty('--ly', `${Math.round(event.clientY - rect.top)}px`);
    target.style.setProperty('--glass-lit', '1');
  };
  const onMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    pending = event;
    if (!frame) frame = requestAnimationFrame(paintLight);
  };
  if (options.pointerLight) document.addEventListener('pointermove', onMove, { passive: true });

  return () => {
    mutation.disconnect();
    resizeObserver?.disconnect();
    document.removeEventListener('pointerdown', trackPoint, { capture: true });
    document.removeEventListener('keydown', trackKeyboardOrigin, { capture: true });
    document.removeEventListener('pointermove', onMove);
    if (frame) cancelAnimationFrame(frame);
    for (const el of tracked.keys()) {
      el.style.removeProperty('--glass-lens');
      el.style.removeProperty('--glass-lit');
      delete el.dataset['lens'];
    }
    tracked.clear();
    clearLenses();
  };
}
