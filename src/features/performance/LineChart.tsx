import { useEffect, useRef } from 'react';
import type { SeriesRing } from './ring';
import { observeResize } from '@/ui/observers';

export interface ChartSeries { idx: number; label: string; color: string; unit?: string }
interface Props {
  ring: SeriesRing;
  /** Bumped by the owner whenever the ring changed (drives redraws). */
  version: number;
  series: ChartSeries[];
  title: string;
  unit: string;
  windowMs: number;
  height?: number;
  /** Fixed upper bound (e.g. 100 for CPU %). */
  fixedMax?: number;
  /** Lower bound for the automatic scale. */
  minMax?: number;
  decimals?: number;
}

const PAD = { l: 46, r: 8, t: 20, b: 14 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Tiny canvas line chart (no dependencies): right-aligned time window, hover readout, DPR aware. */
export function LineChart(p: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hover = useRef<number | null>(null);
  const raf = useRef(0);
  const props = useRef(p);
  props.current = p;

  const draw = (): void => {
    const c = ref.current;
    if (!c) return;
    const q = props.current;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w < 20 || h < 20) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const css = getComputedStyle(c);
    const fg = css.getPropertyValue('--text-2').trim() || '#888';
    const grid = css.getPropertyValue('--border').trim() || '#444';
    const text = css.getPropertyValue('--text').trim() || '#ddd';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const r = q.ring;
    const n = r.length;
    const tMax = n ? r.timeAt(n - 1) : Date.now();
    const tMin = tMax - q.windowMs;
    let first = 0;
    while (first < n && r.timeAt(first) < tMin) first++;
    let max = q.fixedMax ?? 0;
    if (!q.fixedMax) {
      for (const s of q.series) for (let i = first; i < n; i++) { const v = r.valueAt(s.idx, i); if (Number.isFinite(v) && v > max) max = v; }
      max = niceMax(Math.max(max * 1.1, q.minMax ?? 1));
    }
    const pw = w - PAD.l - PAD.r;
    const ph = h - PAD.t - PAD.b;
    const X = (t: number): number => PAD.l + ((t - tMin) / q.windowMs) * pw;
    const Y = (v: number): number => PAD.t + ph - (Math.min(v, max) / max) * ph;
    ctx.font = '11px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = PAD.t + (ph * g) / 4;
      ctx.strokeStyle = grid; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = fg; ctx.textAlign = 'right';
      ctx.fillText(((max * (4 - g)) / 4).toFixed(max < 10 ? 1 : 0), PAD.l - 5, y);
    }
    ctx.textAlign = 'left'; ctx.fillStyle = text; ctx.fillText(`${q.title} (${q.unit})`, PAD.l, 9);
    ctx.fillStyle = fg; ctx.textAlign = 'right'; ctx.fillText(`−${Math.round(q.windowMs / 60000)} min`, PAD.l + 28, h - 5); ctx.fillText('now', w - PAD.r, h - 5);
    ctx.lineWidth = 1.5;
    for (const s of q.series) {
      ctx.strokeStyle = s.color; ctx.beginPath();
      let pen = false;
      for (let i = first; i < n; i++) {
        const v = r.valueAt(s.idx, i);
        if (!Number.isFinite(v)) { pen = false; continue; }
        const x = X(r.timeAt(i)); const y = Y(v);
        if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
      }
      ctx.stroke();
    }
    const hv = hover.current;
    if (hv !== null && n > first) {
      const t = tMin + ((hv - PAD.l) / pw) * q.windowMs;
      let best = first;
      for (let i = first; i < n; i++) if (Math.abs(r.timeAt(i) - t) < Math.abs(r.timeAt(best) - t)) best = i;
      const x = X(r.timeAt(best));
      ctx.strokeStyle = fg; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(x, PAD.t); ctx.lineTo(x, PAD.t + ph); ctx.stroke(); ctx.globalAlpha = 1;
      const dec = q.decimals ?? 1;
      const parts = q.series.map((s) => ({ s, v: r.valueAt(s.idx, best) }));
      let label = new Date(r.timeAt(best)).toLocaleTimeString(undefined, { hour12: false });
      for (const { s, v } of parts) if (Number.isFinite(v)) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x, Y(v), 3, 0, 6.3); ctx.fill(); }
      label += '  ' + parts.map(({ s, v }) => `${s.label} ${Number.isFinite(v) ? v.toFixed(dec) : 'n/a'}`).join('  ');
      const tw = ctx.measureText(label).width + 10;
      const tx = Math.min(Math.max(x - tw / 2, PAD.l), w - tw - 2);
      ctx.fillStyle = css.getPropertyValue('--panel-bg').trim() || '#222'; ctx.globalAlpha = 0.92; ctx.fillRect(tx, 1, tw, 16); ctx.globalAlpha = 1;
      ctx.fillStyle = text; ctx.textAlign = 'left'; ctx.fillText(label, tx + 5, 9);
    }
  };
  const request = (): void => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; draw(); }); };

  useEffect(request, [p.version, p.windowMs, p.series.length]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = observeResize(c, request);
    return () => { ro.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, []);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`${p.title} chart`}
      style={{ width: '100%', height: p.height ?? 130, display: 'block' }}
      onMouseMove={(e) => { hover.current = e.clientX - e.currentTarget.getBoundingClientRect().left; request(); }}
      onMouseLeave={() => { hover.current = null; request(); }}
    />
  );
}
