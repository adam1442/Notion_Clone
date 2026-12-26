import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Button } from '@/ui/Button';
import { observeResize } from '@/ui/observers';
import { useCpuStore } from '../../cpu/cpuStore';
import { flameToSvg, flameToText, type CategoryColors } from '../../cpu/flameExport';
import {
  buildIndex, contentHeight, findMatches, FULL_VIEW, hitTest, layout, lerpView, neighbour, sameView, TextFitter, zoomView,
  type FlameIndex, type FlameView, type LayoutOptions,
} from '../../cpu/flameLayout';
import { textOn } from '../../cpu/heat';
import { copyText, downloadBlob, goToSource } from '../../cpu/sourceNav';
import { useCpuCtx, useDebounced, useFetch } from '../../cpu/useCpu';
import type { FlameCategory, FlameRow, Method } from '../../host/protocol';
import { CPU } from '../../strings.cpu';
import { formatMs, formatPercent } from '../../ui/kit/chartMath';
import { Delayed, EmptyState, InlineAlert, Segmented, Skeleton } from '../../ui/kit/kit';
import { openMethodMenu } from './parts';

const ROW_H = 20;
const MAX_NODES = 5000;
const FALLBACK: CategoryColors = { user: '#56b4e9', framework: '#8d949e', wait: '#d98cbd', gc: '#e69f00', other: '#8d949e' };
const VARS: Record<FlameCategory, string> = { user: '--prof-cpu', framework: '--prof-idle', wait: '--prof-lock', gc: '--prof-gc', other: '--prof-idle' };
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function readColors(el: Element): CategoryColors {
  const cs = getComputedStyle(el);
  const out = { ...FALLBACK };
  (Object.keys(VARS) as FlameCategory[]).forEach((k) => { const v = cs.getPropertyValue(VARS[k]).trim(); if (v) out[k] = v; });
  return out;
}

function hatch(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 8;
  const g = c.getContext('2d');
  if (!g) return null;
  g.strokeStyle = color; g.globalAlpha = 0.7; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(6, 10); g.lineTo(10, 6); g.stroke();
  return ctx.createPattern(c, 'repeat');
}

const stub = (row: FlameRow): Method => ({
  methodId: row.methodId ?? -1, name: row.name, typeName: '', namespace: '', module: '', token: null, isUserCode: row.category === 'user', file: null, line: null, rawName: row.name, isGenerated: false, sourceHint: null,
});

interface Hover { index: number; x: number; y: number }

/** Canvas flame graph: widths are samples, colours are categories, hit-testing is a binary search (see cpu/flameLayout.ts). */
export default function FlameGraphView() {
  const { queries } = useCpuCtx();
  const data = useFetch((q) => q.flame(null, MAX_NODES), []);
  const rows = data.data?.rows;
  const index = useMemo<FlameIndex | null>(() => (rows ? buildIndex(rows) : null), [rows]);
  const request = useCpuStore((s) => s.flameFind);
  const select = useCpuStore((s) => s.select);

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 400 });
  const [inverted, setInverted] = useState(true);
  const [find, setFind] = useState('');
  const debouncedFind = useDebounced(find, 150);
  const [sel, setSel] = useState(-1);
  const [hover, setHover] = useState<Hover | null>(null);
  const [stack, setStack] = useState<{ view: FlameView; label: string }[]>([]);
  const view = useRef<FlameView>(FULL_VIEW);
  const [target, setTarget] = useState<FlameView>(FULL_VIEW);
  const raf = useRef(0);
  const anim = useRef(0);
  const fitter = useRef<{ font: string; fit: TextFitter } | null>(null);
  const matches = useMemo(() => (index ? findMatches(index, debouncedFind) : { flags: new Uint8Array(0), count: 0 }), [index, debouncedFind]);

  const pxHeight = Math.max(size.h, index ? contentHeight(index, ROW_H) + 4 : 0);
  const opts = useMemo<LayoutOptions>(() => ({ pxWidth: size.w, pxHeight, rowHeight: ROW_H, inverted, minPx: 1 }), [size.w, pxHeight, inverted]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = (): void => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: Math.max(200, el.clientWidth), h: Math.max(120, el.clientHeight) }));
    measure();
    const ro = observeResize(el, measure);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    raf.current = 0;
    const cv = canvas.current;
    const g = cv?.getContext('2d');
    if (!cv || !g || !index) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(opts.pxWidth * dpr) || cv.height !== Math.round(opts.pxHeight * dpr)) { cv.width = Math.round(opts.pxWidth * dpr); cv.height = Math.round(opts.pxHeight * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, opts.pxWidth, opts.pxHeight);
    const colors = readColors(cv);
    const font = '11px "Segoe UI", system-ui, sans-serif';
    g.font = font;
    if (fitter.current?.font !== font) fitter.current = { font, fit: new TextFitter((t) => g.measureText(t).width) };
    const fit = fitter.current.fit;
    const pattern = hatch(g, colors.other);
    const dim = debouncedFind.trim() !== '';
    g.textBaseline = 'middle';
    for (const r of layout(index, view.current, opts)) {
      const row = index.rows[r.index]!;
      const fill = colors[row.category] ?? colors.framework;
      const isMatch = !dim || matches.flags[r.index] === 1;
      g.globalAlpha = isMatch ? 1 : 0.22;
      g.fillStyle = row.category === 'other' && pattern ? pattern : fill;
      g.fillRect(r.x, r.y, Math.max(0, r.w - 1), r.h - 1);
      if (r.index === sel || hover?.index === r.index) { g.strokeStyle = textOn(fill); g.lineWidth = 2; g.strokeRect(r.x + 1, r.y + 1, Math.max(0, r.w - 3), r.h - 3); }
      if (r.w > 30 && row.category !== 'other') {
        g.fillStyle = textOn(fill);
        const label = fit.fit(row.name, r.w - 8);
        if (label) g.fillText(label, r.x + 4, r.y + r.h / 2);
      }
    }
    g.globalAlpha = 1;
  }, [index, opts, sel, hover, matches, debouncedFind]);

  const redraw = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(draw); }, [draw]);
  useEffect(() => { redraw(); return () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; }; }, [redraw]);

  // Zoom: animate the window (a single frame when the user prefers reduced motion).
  useEffect(() => {
    const from = view.current;
    if (sameView(from, target)) return;
    if (reducedMotion()) { view.current = target; redraw(); return; }
    const t0 = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / 180);
      view.current = lerpView(from, target, t);
      draw();
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(anim.current);
  }, [target, draw, redraw]);

  useEffect(() => { view.current = FULL_VIEW; setTarget(FULL_VIEW); setStack([]); setSel(-1); }, [rows]);
  useEffect(() => { if (request) setFind(request.text); }, [request?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!inverted && wrap.current) wrap.current.scrollTop = wrap.current.scrollHeight; }, [inverted, pxHeight]);

  const zoomTo = useCallback((i: number) => {
    if (!index) return;
    const row = index.rows[i];
    if (!row || row.methodId === null) return;
    setStack((s) => [...s, { view: target, label: row.name }]);
    setTarget(zoomView(index, i));
  }, [index, target]);
  const zoomOut = useCallback(() => { setStack((s) => { const last = s[s.length - 1]; if (last) setTarget(last.view); return s.slice(0, -1); }); }, []);
  const reset = useCallback(() => { setStack([]); setTarget(FULL_VIEW); }, []);

  const choose = useCallback((i: number) => {
    setSel(i);
    const row = index?.rows[i];
    if (row && row.methodId !== null) select({ methodId: row.methodId, method: stub(row), selfMs: row.selfMs, totalMs: row.ms });
  }, [index, select]);

  const openSource = useCallback(async (i: number) => {
    const row = index?.rows[i];
    if (!row || row.methodId === null) return;
    const [m] = await queries.resolveSymbols([row.methodId]).catch(() => [] as Method[]);
    await goToSource(m ?? stub(row));
  }, [index, queries]);

  const at = (e: MouseEvent): number => {
    const r = canvas.current!.getBoundingClientRect();
    return index ? hitTest(index, view.current, opts, e.clientX - r.left, e.clientY - r.top) : -1;
  };
  const onMove = (e: MouseEvent): void => {
    const i = at(e);
    const r = canvas.current!.getBoundingClientRect();
    setHover((h) => (i < 0 ? (h ? null : h) : h && h.index === i && Math.abs(h.x - (e.clientX - r.left)) < 6 ? h : { index: i, x: e.clientX - r.left, y: e.clientY - r.top }));
  };
  const onContext = (e: MouseEvent): void => {
    const i = at(e);
    const row = index?.rows[i];
    if (!row || row.methodId === null) return;
    e.preventDefault();
    choose(i);
    openMethodMenu(e, { methodId: row.methodId, method: stub(row), selfMs: row.selfMs, totalMs: row.ms }, [
      { id: 'zoom', label: CPU.menu.zoomHere, run: () => zoomTo(i) },
      { id: 'reset', label: CPU.menu.resetZoom, run: reset },
      { id: 'text', label: CPU.menu.copyText, run: () => void copyText(flameToText(index!, i)) },
    ]);
  };

  const onKey = (e: KeyboardEvent): void => {
    if (!index) return;
    if (e.key === 'Escape') { if (stack.length) { e.stopPropagation(); zoomOut(); } return; }
    if (e.key === 'Home') { reset(); return; }
    if (e.key === 'Enter') { if (sel >= 0) { e.preventDefault(); zoomTo(sel); } return; }
    const up = inverted ? 'parent' : 'child';
    const down = inverted ? 'child' : 'parent';
    const dir = e.key === 'ArrowUp' ? up : e.key === 'ArrowDown' ? down : e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null;
    if (!dir) return;
    e.preventDefault();
    const from = sel >= 0 ? sel : index.byDepth[0]?.[0] ?? -1;
    const next = sel < 0 ? from : neighbour(index, from, dir);
    if (next >= 0) choose(next);
  };

  const savePng = (): void => canvas.current?.toBlob((b) => (b ? downloadBlob(b, 'flame-graph.png') : undefined), 'image/png');
  const saveSvg = (): void => {
    if (!index || !canvas.current) return;
    downloadBlob(new Blob([flameToSvg(index, view.current, opts, readColors(canvas.current))], { type: 'image/svg+xml' }), 'flame-graph.svg');
  };

  if (data.error) return <InlineAlert tone="bad" title={data.error.message} actions={<Button size="sm" onClick={data.reload}>{CPU.retry}</Button>}>{data.error.hint}</InlineAlert>;
  if (!data.data || !index) return <Delayed><Skeleton rows={8} height={20} /></Delayed>;
  if (rows!.length === 0) return <EmptyState icon="cpu" title={CPU.empty.title} text={CPU.empty.text} />;

  const hoverRow = hover ? index.rows[hover.index] : null;
  const capped = rows!.some((r) => r.category === 'other');
  return (
    <div className="kp-flame">
      <div className="kp-hs-tools">
        <Segmented<'icicle' | 'flame'> label={CPU.flame.orientation} size="sm" value={inverted ? 'icicle' : 'flame'} onChange={(v) => setInverted(v === 'icicle')} options={[{ value: 'icicle', label: CPU.flame.icicleLayout }, { value: 'flame', label: CPU.flame.flameLayout }]} />
        <input className="input kp-search" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={CPU.flame.find} aria-label={CPU.flame.find} />
        {debouncedFind && <span className="kp-muted" aria-live="polite">{CPU.flame.matches(matches.count)}</span>}
        <span className="kp-grow" />
        <Button size="sm" disabled={stack.length === 0} onClick={zoomOut}>{CPU.actions.zoomOut}</Button>
        <Button size="sm" onClick={() => void copyText(flameToText(index))}>{CPU.actions.copyText}</Button>
        <Button size="sm" onClick={savePng}>{CPU.actions.exportPng}</Button>
        <Button size="sm" onClick={saveSvg}>{CPU.actions.exportSvg}</Button>
      </div>
      {stack.length > 0 && (
        <nav className="kp-crumbs" aria-label={CPU.actions.zoomOut}>
          <button type="button" className="kp-link" onClick={reset}>{CPU.actions.resetZoom}</button>
          {stack.map((s, i) => <span key={i}><span className="kp-muted" aria-hidden="true"> › </span>{i === stack.length - 1 ? <strong>{s.label}</strong> : <button type="button" className="kp-link" onClick={() => { setTarget(stack[i + 1]!.view); setStack(stack.slice(0, i + 1)); }}>{s.label}</button>}</span>)}
        </nav>
      )}
      <div className="kp-flame-scroll" ref={wrap}>
        <canvas
          ref={canvas} className="kp-flame-canvas" style={{ width: opts.pxWidth, height: opts.pxHeight }} tabIndex={0} role="img" aria-label={CPU.flame.summary(rows!.length)}
          onMouseMove={onMove} onMouseLeave={() => setHover(null)} onClick={(e) => { const i = at(e); if (i >= 0) { choose(i); zoomTo(i); } }}
          onDoubleClick={(e) => { const i = at(e); if (i >= 0) void openSource(i); }} onContextMenu={onContext} onKeyDown={onKey}
        />
        {hover && hoverRow && (
          <div className="kp-flame-tip" role="tooltip" style={{ left: Math.min(hover.x + 12, opts.pxWidth - 260), top: hover.y + 14 }}>
            <strong dir="auto">{hoverRow.name}</strong>
            {hoverRow.methodId === null
              ? <div className="kp-muted">{CPU.flame.other} · {formatMs(hoverRow.ms)}</div>
              : <div>{CPU.flame.tip(hoverRow.name, formatMs(hoverRow.selfMs), formatMs(hoverRow.ms), formatPercent(hoverRow.widthFraction * 100)).replace(`${hoverRow.name} — `, '')}</div>}
          </div>
        )}
      </div>
      <div className="kp-flame-legend" aria-label="Legend">
        {(['user', 'framework', 'wait', 'gc'] as const).map((k) => <span key={k}><i data-cat={k} />{CPU.flame.legend[k]}</span>)}
        {capped && <span title={CPU.flame.capped}><i data-cat="other" />{CPU.flame.legend.other}</span>}
      </div>
    </div>
  );
}
