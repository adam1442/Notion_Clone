import { formatMs, formatPercent } from '../ui/kit/chartMath';
import { layout, type FlameIndex, type FlameView, type LayoutOptions } from './flameLayout';
import { textOn } from './heat';

/** Sharing helpers of the flame graph: indented text and a standalone SVG (the PNG comes from the canvas itself). */

/** Indented outline of the (visible part of the) flame graph, widest first. `rootIndex` = -1 starts at the top. */
export function flameToText(index: FlameIndex, rootIndex = -1, maxLines = 400, minPercent = 0.5): string {
  const kids = new Map<number, number[]>();
  index.rows.forEach((_, i) => {
    const p = index.parent[i]!;
    (kids.get(p) ?? kids.set(p, []).get(p)!).push(i);
  });
  const lines: string[] = [];
  const walk = (i: number, depth: number): void => {
    if (lines.length >= maxLines) return;
    const r = index.rows[i]!;
    if (r.widthFraction * 100 < minPercent) return;
    lines.push(`${'  '.repeat(depth)}${r.name}  ${formatPercent(r.widthFraction * 100)} · ${formatMs(r.ms)}`);
    for (const c of (kids.get(i) ?? []).sort((a, b) => index.rows[b]!.widthFraction - index.rows[a]!.widthFraction)) walk(c, depth + 1);
  };
  const start = rootIndex >= 0 ? [rootIndex] : (kids.get(-1) ?? []).sort((a, b) => index.rows[b]!.widthFraction - index.rows[a]!.widthFraction);
  for (const i of start) walk(i, 0);
  if (lines.length >= maxLines) lines.push('…');
  return lines.join('\n');
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type CategoryColors = Record<'user' | 'framework' | 'wait' | 'gc' | 'other', string>;

/** A self-contained SVG of what is visible now (text is cut by an estimated character width; no fonts are embedded). */
export function flameToSvg(index: FlameIndex, view: FlameView, o: LayoutOptions, colors: CategoryColors, charPx = 6.2): string {
  const rects = layout(index, view, o);
  const body = rects.map((r) => {
    const row = index.rows[r.index]!;
    const fill = colors[row.category] ?? colors.framework;
    const room = Math.floor((r.w - 6) / charPx);
    const label = room >= 3 ? (row.name.length > room ? `${row.name.slice(0, room - 1)}…` : row.name) : '';
    return `<g><title>${esc(`${row.name} — ${formatPercent(row.widthFraction * 100)}, ${formatMs(row.ms)}`)}</title>`
      + `<rect x="${r.x.toFixed(1)}" y="${r.y}" width="${Math.max(0, r.w - 1).toFixed(1)}" height="${r.h - 1}" fill="${fill}"${row.category === 'other' ? ' fill-opacity="0.5"' : ''}/>`
      + (label ? `<text x="${(r.x + 3).toFixed(1)}" y="${r.y + r.h - 5}" fill="${textOn(fill)}" font-size="11" font-family="Segoe UI, sans-serif">${esc(label)}</text>` : '')
      + '</g>';
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.pxWidth}" height="${o.pxHeight}" viewBox="0 0 ${o.pxWidth} ${o.pxHeight}"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`;
}
