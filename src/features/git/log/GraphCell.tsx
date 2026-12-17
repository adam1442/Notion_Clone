import { memo, useLayoutEffect, useRef } from 'react';
import { LANE_COLORS, type GraphRow } from '../graph/layout';

export const LANE_W = 14;
export const ROW_H = 24;

const col = (i: number): string => LANE_COLORS[i % LANE_COLORS.length] ?? '#888';
const cx = (lane: number): number => lane * LANE_W + LANE_W / 2 + 2;

/**
 * One small canvas per *visible* row (the list is virtualized, so ~30 canvases at most). A single big canvas would need
 * the scroll window of the list; per-row strips keep the list generic and cost ≈ nothing to draw.
 */
export const GraphCell = memo(function GraphCell({ row, lanes, merge }: { row: GraphRow; lanes: number; merge: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = lanes * LANE_W + 6;
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(ROW_H * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, ROW_H);
    g.lineWidth = 1.6;
    const mid = ROW_H / 2;
    const line = (x1: number, y1: number, x2: number, y2: number, color: string): void => {
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(x1, y1);
      if (x1 === x2) g.lineTo(x2, y2);
      else g.bezierCurveTo(x1, (y1 + y2) / 2, x2, (y1 + y2) / 2, x2, y2);
      g.stroke();
    };
    for (const p of row.passes) line(cx(p.lane), 0, cx(p.lane), ROW_H, col(p.color));
    for (const i of row.ins) line(cx(i.from), 0, cx(row.lane), mid, col(i.color));
    for (const o of row.outs) line(cx(row.lane), mid, cx(o.to), ROW_H, col(o.color));
    g.fillStyle = col(row.color);
    g.beginPath();
    g.arc(cx(row.lane), mid, merge ? 3.5 : 4.2, 0, Math.PI * 2);
    g.fill();
    if (merge) {
      g.strokeStyle = getComputedStyle(c).getPropertyValue('--bg-tool') || '#2b2d30';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }, [row, w, merge]);
  return <canvas ref={ref} className="git-graph" style={{ width: w, height: ROW_H }} aria-hidden />;
});
