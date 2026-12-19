/** Pure geometry for the data-tip hover bridge and placement (client coordinates, y grows downwards). */
export interface Pt { x: number; y: number }
export interface Rect { left: number; top: number; right: number; bottom: number }

const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
export function convexHull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const build = (list: Pt[]): Pt[] => { const h: Pt[] = []; for (const q of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...build(p), ...build([...p].reverse())];
}
export function inHull(hull: Pt[], p: Pt): boolean {
  if (hull.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < hull.length; i++) {
    const c = cross(hull[i]!, hull[(i + 1) % hull.length]!, p);
    if (c === 0) continue; const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}
export const inRect = (r: Rect, p: Pt, pad = 0): boolean => p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad;
const corners = (r: Rect, pad: number): Pt[] => [{ x: r.left - pad, y: r.top - pad }, { x: r.right + pad, y: r.top - pad }, { x: r.right + pad, y: r.bottom + pad }, { x: r.left - pad, y: r.bottom + pad }];
/**
 * Safe zone = convex hull of the token and the popup (each padded a little): the pointer may travel anywhere inside it —
 * across the gap, diagonally, over other tokens — without the tip closing or switching.
 */
export function safeZone(token: Rect, popup: Rect | undefined, pad = 4): Pt[] { return convexHull([...corners(token, pad), ...(popup ? corners(popup, pad) : [])]); }

export interface Placement { left: number; above: boolean; edge: number; maxHeight: number }
/** Opens below the token unless there is clearly more room above; `edge` is `top` (below) or `bottom` (above) in CSS px. */
export function placeTip(token: Rect, vw: number, vh: number, width: number): Placement {
  const below = vh - token.bottom - 10; const above = token.top - 10;
  const up = below < 220 && above > below;
  return { left: Math.max(4, Math.min(token.left, vw - width - 4)), above: up, edge: up ? vh - token.top + 2 : token.bottom + 2, maxHeight: Math.max(120, Math.min(440, up ? above : below)) };
}
