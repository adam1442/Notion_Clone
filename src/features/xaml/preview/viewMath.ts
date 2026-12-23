/** Pure geometry of the design surface (zoom/pan helpers shared by the canvas, the breadcrumb and the tests). */
export const MARGIN = 12;
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Largest zoom ≤ 1 at which the whole picture (CSS px `baseW × baseH` at zoom 1) fits the stage. */
export function fitZoom(boxW: number, boxH: number, baseW: number, baseH: number): number {
  return baseW && boxW ? Math.min(1, (boxW - MARGIN * 2) / baseW, (boxH - MARGIN * 2) / baseH) : 1;
}

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * Zoom + pan that centres an element (DIP rectangle) in the stage, filling at most 80 % of it.
 * `cssPerDip1` = CSS pixels per DIP at zoom 1 (`image.scale / devicePixelRatio`).
 */
export function zoomToRect(el: Rect, cssPerDip1: number, box: { w: number; h: number }, maxZoom = MAX_ZOOM): { zoom: number; panX: number; panY: number } {
  const w = Math.max(1, el.w);
  const h = Math.max(1, el.h);
  const k = Math.min((box.w * 0.8) / w, (box.h * 0.8) / h);
  const zoom = clamp(k / cssPerDip1, MIN_ZOOM, maxZoom);
  const kk = cssPerDip1 * zoom;
  return { zoom, panX: box.w / 2 - (el.x + el.w / 2) * kk, panY: box.h / 2 - (el.y + el.h / 2) * kk };
}

/** Stage sizes registered by mounted canvases (so non-canvas UI can compute zoom-to-element). */
export const stageSizes = new Map<string, { w: number; h: number }>();

export function stepZoom(z: number, dir: 1 | -1): number {
  return clamp(dir > 0 ? z * 1.25 : z / 1.25, MIN_ZOOM, MAX_ZOOM);
}
