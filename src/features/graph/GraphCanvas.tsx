import { useCallback, useEffect, useMemo, useRef } from 'react';
import { degreeMap, adjacency, type Graph, type GraphNodeType } from '@/core/graph/graph';
import { edgesToIndexPairs } from '@/core/graph/layout';
import type { ID } from '@/core/model/types';
import { useGraphLayout } from './useGraphLayout';
import styles from './graph.module.css';

export interface GraphCanvasProps {
  graph: Graph;
  /** Node highlighted and centred (search result or the current page). */
  focusId: ID | null;
  focusTick: number;
  reduced: boolean;
  paused: boolean;
  onOpen: (id: ID) => void;
}

interface View {
  scale: number;
  tx: number;
  ty: number;
}

const radiusOf = (degree: number): number => 4 + Math.min(8, Math.sqrt(degree) * 1.6);

function drawShape(ctx: CanvasRenderingContext2D, type: GraphNodeType, x: number, y: number, r: number): void {
  ctx.beginPath();
  if (type === 'database') ctx.rect(x - r, y - r, r * 2, r * 2);
  else if (type === 'row') {
    ctx.moveTo(x, y - r * 1.2);
    ctx.lineTo(x + r * 1.2, y);
    ctx.lineTo(x, y + r * 1.2);
    ctx.lineTo(x - r * 1.2, y);
    ctx.closePath();
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * Canvas 2D renderer (ADR-0009: DOM/SVG per node does not hold 60 fps beyond a few hundred nodes;
 * the accessible equivalent is the Connections list, so the canvas is aria-hidden). Pan with drag,
 * zoom with the wheel around the pointer, hover highlights the neighbourhood, click opens the page.
 * Drawing is demand-driven (requestAnimationFrame only when something changed).
 */
export function GraphCanvas({ graph, focusId, focusTick, reduced, paused, onOpen }: GraphCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const positions = useRef<Float32Array>(new Float32Array(0));
  const view = useRef<View>({ scale: 1, tx: 0, ty: 0 });
  const size = useRef({ w: 300, h: 300, dpr: 1 });
  const hover = useRef<number>(-1);
  const frame = useRef(0);
  const fitted = useRef(false);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);

  const ids = useMemo(() => graph.nodes.map((n) => n.id), [graph.nodes]);
  const pairs = useMemo(() => edgesToIndexPairs(ids, graph.edges), [ids, graph.edges]);
  const degree = useMemo(() => {
    const d = degreeMap(graph);
    return ids.map((id) => d.get(id) ?? 0);
  }, [graph, ids]);
  const neighbours = useMemo(() => adjacency(graph), [graph]);
  const layoutKey = useMemo(() => `${ids.join(',')}|${graph.edges.length}`, [ids, graph.edges.length]);

  const draw = useCallback(() => {
    frame.current = 0;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { w, h, dpr } = size.current;
    const v = view.current;
    const css = getComputedStyle(canvas);
    const color = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback;
    const edgeColor = color('--border-default', '#8884');
    const nodeColor = color('--accent', '#5b5bd6');
    const dbColor = color('--text-primary', '#222');
    const rowColor = color('--text-secondary', '#666');
    const textColor = color('--text-primary', '#222');
    const bg = color('--surface-app', '#fff');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pos = positions.current;
    const hovered = hover.current;
    const hoveredId = hovered >= 0 ? ids[hovered] : undefined;
    const near = hoveredId ? neighbours.get(hoveredId) : undefined;
    const sx = (x: number): number => x * v.scale + v.tx;
    const sy = (y: number): number => y * v.scale + v.ty;
    const index = new Map(ids.map((id, i) => [id, i]));

    ctx.lineWidth = 1;
    for (const e of graph.edges) {
      const a = index.get(e.source);
      const b = index.get(e.target);
      if (a === undefined || b === undefined) continue;
      const lit = hoveredId !== undefined && (e.source === hoveredId || e.target === hoveredId);
      ctx.globalAlpha = hoveredId === undefined || lit ? 0.9 : 0.12;
      ctx.strokeStyle = lit ? nodeColor : edgeColor;
      ctx.setLineDash(e.kind === 'relation' ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(sx(pos[a * 2] ?? 0), sy(pos[a * 2 + 1] ?? 0));
      ctx.lineTo(sx(pos[b * 2] ?? 0), sy(pos[b * 2 + 1] ?? 0));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const showLabels = v.scale > 1.1;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    graph.nodes.forEach((node, i) => {
      const x = sx(pos[i * 2] ?? 0);
      const y = sy(pos[i * 2 + 1] ?? 0);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
      const isFocus = node.id === focusId;
      const dim = hoveredId !== undefined && node.id !== hoveredId && !near?.has(node.id);
      ctx.globalAlpha = dim ? 0.18 : 1;
      const r = radiusOf(degree[i] ?? 0) * Math.min(1.6, Math.max(0.7, v.scale));
      drawShape(ctx, node.type, x, y, r);
      ctx.fillStyle = node.type === 'page' ? nodeColor : node.type === 'database' ? dbColor : rowColor;
      ctx.fill();
      if (isFocus || node.id === hoveredId) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = textColor;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (showLabels || isFocus || node.id === hoveredId || (near?.has(node.id) ?? false)) {
        const label = node.title.trim() === '' ? '…' : node.title;
        ctx.globalAlpha = dim ? 0.18 : 1;
        ctx.lineWidth = 3;
        ctx.strokeStyle = bg;
        ctx.strokeText(label, x + r + 4, y);
        ctx.lineWidth = 1;
        ctx.fillStyle = textColor;
        ctx.fillText(label, x + r + 4, y);
      }
    });
    ctx.globalAlpha = 1;
  }, [graph, ids, neighbours, degree, focusId]);

  const schedule = useCallback(() => {
    if (frame.current === 0) frame.current = requestAnimationFrame(draw);
  }, [draw]);

  const fit = useCallback(() => {
    const pos = positions.current;
    if (pos.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.length; i += 2) {
      minX = Math.min(minX, pos[i] ?? 0);
      maxX = Math.max(maxX, pos[i] ?? 0);
      minY = Math.min(minY, pos[i + 1] ?? 0);
      maxY = Math.max(maxY, pos[i + 1] ?? 0);
    }
    const { w, h } = size.current;
    const scale = Math.min(1.6, 0.85 * Math.min(w / Math.max(40, maxX - minX), h / Math.max(40, maxY - minY)));
    view.current = { scale, tx: w / 2 - ((minX + maxX) / 2) * scale, ty: h / 2 - ((minY + maxY) / 2) * scale };
  }, []);

  useGraphLayout(layoutKey, ids.length, pairs, { reduced, paused }, ({ positions: p, settled }) => {
    positions.current = p;
    if (!fitted.current || settled) {
      if (!fitted.current) fitted.current = true;
      if (settled) fit();
      else if (p.length > 0) fit();
    }
    schedule();
  });

  // New graph: refit on the next frames.
  useEffect(() => {
    fitted.current = false;
  }, [layoutKey]);

  // Size / DPR.
  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return undefined;
    const resize = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const w = host.clientWidth;
      const h = host.clientHeight;
      size.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.inlineSize = `${w}px`;
      canvas.style.blockSize = `${h}px`;
      schedule();
    };
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(host);
    return () => observer?.disconnect();
  }, [schedule]);

  // Centre on the focused node (search result).
  useEffect(() => {
    if (!focusId) return;
    const i = ids.indexOf(focusId);
    if (i < 0) return;
    const { w, h } = size.current;
    const scale = Math.max(view.current.scale, 1.4);
    view.current = {
      scale,
      tx: w / 2 - (positions.current[i * 2] ?? 0) * scale,
      ty: h / 2 - (positions.current[i * 2 + 1] ?? 0) * scale,
    };
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-centres on every explicit request
  }, [focusTick]);

  useEffect(() => {
    schedule();
    return () => {
      if (frame.current !== 0) cancelAnimationFrame(frame.current);
    };
  }, [schedule]);

  const hit = (clientX: number, clientY: number): number => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return -1;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const v = view.current;
    let best = -1;
    let bestD = Infinity;
    const pos = positions.current;
    for (let i = 0; i < ids.length; i += 1) {
      const dx = (pos[i * 2] ?? 0) * v.scale + v.tx - x;
      const dy = (pos[i * 2 + 1] ?? 0) * v.scale + v.ty - y;
      const d = dx * dx + dy * dy;
      const r = radiusOf(degree[i] ?? 0) + 5;
      if (d < r * r && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    return best;
  };

  return (
    <div ref={hostRef} className={styles['canvasHost']}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={styles['canvas']}
        onWheel={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const v = view.current;
          const factor = Math.exp(-event.deltaY * 0.0015);
          const scale = Math.max(0.2, Math.min(6, v.scale * factor));
          const px = event.clientX - rect.left;
          const py = event.clientY - rect.top;
          view.current = {
            scale,
            tx: px - ((px - v.tx) / v.scale) * scale,
            ty: py - ((py - v.ty) / v.scale) * scale,
          };
          schedule();
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, tx: view.current.tx, ty: view.current.ty, moved: false };
        }}
        onPointerMove={(event) => {
          const d = drag.current;
          if (d) {
            const dx = event.clientX - d.x;
            const dy = event.clientY - d.y;
            if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
            if (d.moved) {
              view.current = { ...view.current, tx: d.tx + dx, ty: d.ty + dy };
              schedule();
            }
            return;
          }
          const i = hit(event.clientX, event.clientY);
          if (i !== hover.current) {
            hover.current = i;
            event.currentTarget.style.cursor = i >= 0 ? 'pointer' : 'grab';
            schedule();
          }
        }}
        onPointerUp={(event) => {
          const d = drag.current;
          drag.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          if (d && !d.moved) {
            const i = hit(event.clientX, event.clientY);
            const id = i >= 0 ? ids[i] : undefined;
            if (id) onOpen(id);
          }
        }}
        onPointerLeave={() => {
          if (hover.current !== -1) {
            hover.current = -1;
            schedule();
          }
        }}
      />
    </div>
  );
}
