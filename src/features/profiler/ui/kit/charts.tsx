import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import type { TimeRange } from '../../host/protocol';
import {
  brushFromDrag, clampRange, downsampleMinMax, formatByUnit, formatClock, linearScale, maxOf, moveRange, nearestIndex, niceCeil, pxToTime, timeDomain, timeToPx, zoomRange,
  type ChartSource, type Domain,
} from './chartMath';

export interface ChartSeries {
  label: string;
  /** CSS custom property, e.g. `--prof-cpu`. */
  color: string;
  unit: string;
  fill?: boolean;
  /** Value of the source series to draw. */
  index: number;
}

export interface ChartMark { t: number; label: string }

const MAX_POINTS = 4096;

/** Size of an element in CSS pixels plus the device pixel ratio; re-measured on resize and on zoom (DPR change). */
export function useCanvasBox(ref: RefObject<HTMLElement | null>, fixedHeight?: number): { w: number; h: number; dpr: number } {
  const [box, setBox] = useState({ w: 0, h: fixedHeight ?? 0, dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      setBox((b) => (Math.abs(b.w - r.width) < 0.5 && Math.abs(b.h - (fixedHeight ?? r.height)) < 0.5 && b.dpr === dpr ? b : { w: r.width, h: fixedHeight ?? r.height, dpr }));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    // 100 % → 125 % → 150 % changes the ratio without resizing the element.
    let mq: MediaQueryList | null = null;
    const onDpr = (): void => { measure(); listen(); };
    const listen = (): void => {
      mq?.removeEventListener('change', onDpr);
      mq = typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`) : null;
      mq?.addEventListener('change', onDpr);
    };
    listen();
    return () => { ro?.disconnect(); mq?.removeEventListener('change', onDpr); };
  }, [ref, fixedHeight]);
  return box;
}

export const colorOf = (el: Element, name: string): string => getComputedStyle(el).getPropertyValue(name).trim() || '#888';

/** Prepares the 2-D context for CSS-pixel drawing; the backing store is `css * dpr`, so lines are crisp at 100/125/150 %. */
export function prepare(canvas: HTMLCanvasElement, w: number, h: number, dpr: number): CanvasRenderingContext2D | null {
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

const DASHES: number[][] = [[], [5, 3], [1.5, 3], [8, 3, 1.5, 3]];

// ---------- Sparkline ----------
/** A tiny filled line of one series. `version` changes when the source has new data. */
export function Sparkline({ source, series = 0, color = '--prof-cpu', version, height = 28, label }: { source: ChartSource; series?: number; color?: string; version?: number; height?: number; label?: string }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const buf = useRef({ t: new Float64Array(512), v: new Float64Array(512) });
  const { w, h, dpr } = useCanvasBox(wrap, height);
  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 2) return;
    const ctx = prepare(c, w, h, dpr);
    if (!ctx) return;
    const { t, v } = buf.current;
    const n = downsampleMinMax(source, series, Math.max(2, Math.floor(w / 2)), t, v);
    if (n < 2) return;
    let max = 0;
    for (let i = 0; i < n; i++) if (v[i]! > max) max = v[i]!;
    const d = timeDomain(source);
    const x = linearScale(d.from, d.to, 1, w - 1);
    const y = linearScale(0, niceCeil(max), h - 2, 2);
    const col = colorOf(c, color);
    ctx.beginPath();
    let open = false; let firstX = 0; let lastX = 0;
    for (let i = 0; i < n; i++) {
      const val = v[i]!;
      if (Number.isNaN(val)) { open = false; continue; }
      if (!open) { ctx.moveTo(x(t[i]!), y(val)); open = true; firstX = x(t[i]!); } else ctx.lineTo(x(t[i]!), y(val));
      lastX = x(t[i]!);
    }
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.lineTo(lastX, h); ctx.lineTo(firstX, h); ctx.closePath();
    ctx.globalAlpha = 0.16; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1;
  }, [source, series, color, version, w, h, dpr]);
  return <span className="kp-spark" ref={wrap} style={{ height }}><canvas ref={canvas} style={{ width: w, height: h }} role="img" aria-label={label ?? 'Trend'} /></span>;
}

// ---------- TimeChart ----------
export interface TimeChartProps {
  source: ChartSource;
  series: readonly ChartSeries[];
  /** Changes when the source has new points. */
  version: number;
  height?: number;
  /** Fixed time window (ms). Default: the whole source. */
  domain?: Domain;
  /** Shared y axis maximum; default: nice maximum of the data. */
  yMax?: number;
  brush?: TimeRange | null;
  onBrush?(r: TimeRange | null): void;
  marks?: readonly ChartMark[];
  /** What the chart shows, for screen readers. */
  summary: string;
  formatTime?(t: number): string;
  /** Overrides the hover read-out lines (e.g. a stacked chart shows the layer values, not the sums). */
  readout?(index: number): string[];
}

const PAD = { l: 44, r: 8, t: 8, b: 20 };

/**
 * Multi-series canvas chart: ring-buffer fed, min/max down-sampled to the width, hover crosshair with a value read-out,
 * brush selection (drag; `Esc` clears; arrows move; `+`/`-` zoom), DPR-aware, redraws only when its inputs change
 * (no animation loop, so it respects reduced motion by construction).
 */
export function TimeChart({ source, series, version, height = 140, domain, yMax, brush = null, onBrush, marks, summary, formatTime = (t) => formatClock(t), readout }: TimeChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bufs = useRef<{ t: Float64Array; v: Float64Array }[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ a: number; b: number } | null>(null);
  const [dragView, setDragView] = useState<{ a: number; b: number } | null>(null);
  const { w, h, dpr } = useCanvasBox(wrap, height);
  while (bufs.current.length < series.length) bufs.current.push({ t: new Float64Array(MAX_POINTS), v: new Float64Array(MAX_POINTS) });

  const dom = domain ?? timeDomain(source);
  const plotW = Math.max(1, w - PAD.l - PAD.r);
  const plotH = Math.max(1, h - PAD.t - PAD.b);

  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 40) return;
    const ctx = prepare(c, w, h, dpr);
    if (!ctx) return;
    const text = colorOf(c, '--text-2');
    const grid = colorOf(c, '--border-subtle');
    const top = yMax ?? niceCeil(maxOf(source, series.map((s) => s.index)));
    const x = linearScale(dom.from, dom.to, PAD.l, PAD.l + plotW);
    const y = linearScale(0, top, PAD.t + plotH, PAD.t);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    // grid + y labels
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.fillStyle = text; ctx.textAlign = 'right';
    for (let i = 0; i <= 2; i++) {
      const gy = Math.round(y((top * i) / 2)) + 0.5;
      ctx.beginPath(); ctx.moveTo(PAD.l, gy); ctx.lineTo(PAD.l + plotW, gy); ctx.stroke();
      ctx.fillText(formatByUnit((top * i) / 2, series[0]?.unit ?? ''), PAD.l - 6, gy);
    }
    // x labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const ticks = Math.max(2, Math.min(6, Math.floor(plotW / 90)));
    for (let i = 0; i <= ticks; i++) { const t = dom.from + ((dom.to - dom.from) * i) / ticks; ctx.fillText(formatTime(t), x(t), PAD.t + plotH + 4); }
    // brush under the lines
    if (brush) {
      const bx0 = timeToPx(brush.fromMs, PAD.l, plotW, dom); const bx1 = timeToPx(brush.toMs, PAD.l, plotW, dom);
      ctx.globalAlpha = 0.14; ctx.fillStyle = colorOf(c, '--accent'); ctx.fillRect(bx0, PAD.t, Math.max(1, bx1 - bx0), plotH); ctx.globalAlpha = 1;
      ctx.fillStyle = colorOf(c, '--accent'); ctx.fillRect(bx0, PAD.t, 1.5, plotH); ctx.fillRect(bx1 - 1.5, PAD.t, 1.5, plotH);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, plotW, plotH + 1); ctx.clip();
    series.forEach((s, si) => {
      const b = bufs.current[si]!;
      const n = downsampleMinMax(source, s.index, Math.max(2, Math.floor(plotW)), b.t, b.v);
      if (n < 1) return;
      const col = colorOf(c, s.color);
      ctx.beginPath();
      let open = false; let firstX = 0; let lastX = 0;
      for (let i = 0; i < n; i++) {
        const val = b.v[i]!;
        if (Number.isNaN(val)) { open = false; continue; }
        const px = x(b.t[i]!); const py = y(Math.min(val, top));
        if (!open) { ctx.moveTo(px, py); open = true; firstX = px; } else ctx.lineTo(px, py);
        lastX = px;
      }
      ctx.setLineDash(DASHES[si % DASHES.length]!); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.setLineDash([]);
      if (s.fill && open) { ctx.lineTo(lastX, PAD.t + plotH); ctx.lineTo(firstX, PAD.t + plotH); ctx.closePath(); ctx.globalAlpha = 0.14; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1; }
    });
    ctx.restore();
    // marks: diamonds at the top
    if (marks?.length) {
      ctx.fillStyle = colorOf(c, '--prof-exc');
      for (const m of marks) {
        if (m.t < dom.from || m.t > dom.to) continue;
        const mx = x(m.t);
        ctx.beginPath(); ctx.moveTo(mx, PAD.t); ctx.lineTo(mx + 4, PAD.t + 4); ctx.lineTo(mx, PAD.t + 8); ctx.lineTo(mx - 4, PAD.t + 4); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(mx), PAD.t + 8, 1, plotH - 8); ctx.globalAlpha = 1;
      }
    }
    // drag preview
    if (dragView) {
      const a = Math.min(dragView.a, dragView.b); const b = Math.max(dragView.a, dragView.b);
      ctx.globalAlpha = 0.18; ctx.fillStyle = colorOf(c, '--accent'); ctx.fillRect(a, PAD.t, b - a, plotH); ctx.globalAlpha = 1;
    }
    // crosshair + read-out
    if (hover !== null && source.length > 0) {
      const idx = nearestIndex(source, pxToTime(hover, PAD.l, plotW, dom));
      if (idx >= 0) {
        const hx = Math.round(x(source.timeAt(idx))) + 0.5;
        ctx.strokeStyle = text; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, PAD.t); ctx.lineTo(hx, PAD.t + plotH); ctx.stroke();
        const lines = [formatTime(source.timeAt(idx)), ...(readout ? readout(idx) : series.map((s) => `${s.label}: ${formatByUnit(source.valueAt(s.index, idx), s.unit)}`))];
        ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 12;
        const th = lines.length * 15 + 6;
        const bx = hx + 8 + tw > w ? hx - 8 - tw : hx + 8;
        ctx.fillStyle = colorOf(c, '--bg-popup'); ctx.strokeStyle = colorOf(c, '--border'); ctx.fillRect(bx, PAD.t + 2, tw, th); ctx.strokeRect(bx + 0.5, PAD.t + 2.5, tw - 1, th - 1);
        ctx.fillStyle = colorOf(c, '--text');
        lines.forEach((l, i) => ctx.fillText(l, bx + 6, PAD.t + 2 + 10 + i * 15));
      }
    }
  }, [source, series, version, w, h, dpr, dom.from, dom.to, yMax, brush, marks, dragView, hover, plotW, plotH, formatTime, readout]);

  const xOf = (e: RPointerEvent): number => e.clientX - (canvas.current?.getBoundingClientRect().left ?? 0);

  const down = (e: RPointerEvent): void => {
    if (!onBrush) return;
    canvas.current?.setPointerCapture?.(e.pointerId);
    drag.current = { a: xOf(e), b: xOf(e) };
  };
  const move = (e: RPointerEvent): void => {
    const x = xOf(e);
    setHover(x >= PAD.l && x <= PAD.l + plotW ? x : null);
    if (drag.current) { drag.current.b = x; setDragView({ ...drag.current }); }
  };
  const up = (): void => {
    const d = drag.current;
    drag.current = null; setDragView(null);
    if (d && onBrush) onBrush(brushFromDrag(d.a, d.b, PAD.l, plotW, dom));
  };
  const key = (e: KeyboardEvent): void => {
    if (!onBrush) return;
    const full: TimeRange = { fromMs: dom.from, toMs: dom.to };
    const cur = brush ?? full;
    const step = (cur.toMs - cur.fromMs) * 0.1;
    if (e.key === 'Escape') { if (brush) { e.stopPropagation(); onBrush(null); } }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); onBrush(moveRange(cur, -step, dom)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onBrush(moveRange(cur, step, dom)); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); onBrush(zoomRange(cur, 0.5, dom)); }
    else if (e.key === '-') { e.preventDefault(); onBrush(brush ? clampRange(zoomRange(cur, 2, dom), dom) : null); }
    else if (e.key === '0') { onBrush(null); }
  };
  const latest = source.length > 0 ? source.length - 1 : -1;
  const sr = latest >= 0 ? series.map((s) => `${s.label} ${formatByUnit(source.valueAt(s.index, latest), s.unit)}`).join(', ') : 'No data yet';

  return (
    <div className="kp-chart" ref={wrap} style={{ height }} role="group" aria-label={summary} tabIndex={onBrush ? 0 : -1} onKeyDown={key}>
      <canvas ref={canvas} style={{ width: w, height: h, touchAction: 'none' }} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => { setHover(null); }} />
      <span className="kp-sr" role="status">{sr}</span>
      <ChartLegend series={series} />
    </div>
  );
}

const ChartLegend = ({ series }: { series: readonly ChartSeries[] }) => (
  <ul className="kp-legend" aria-hidden="true">
    {series.map((s, i) => <li key={s.label} style={{ '--kp-c': `var(${s.color})` } as React.CSSProperties}><svg width="18" height="6" aria-hidden="true"><line x1="0" y1="3" x2="18" y2="3" stroke="var(--kp-c)" strokeWidth="2" strokeDasharray={(DASHES[i % DASHES.length] ?? []).join(' ')} /></svg>{s.label}</li>)}
  </ul>
);
