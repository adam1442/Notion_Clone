import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import './pages.css';
import { Button } from '@/ui/Button';
import { profilerHost } from '../host/client';
import { RuntimeQueries } from '../host/runtimeQueries';
import type { MarkerRow, Series, TimeRange } from '../host/protocol';
import { getPaths } from '../session/paths';
import { useFocus } from '../store/focusStore';
import { useRecording } from '../store/recordingStore';
import { useSessions } from '../store/sessionsStore';
import { useTimeline } from '../store/timelineStore';
import { useProfilerUi, useTimeRange } from '../store/uiStore';
import {
  applyDrag, axisTicks, hitMarker, isFullDomain, layoutLanes, MARKER_NAME, MARKER_VIEW, nearestTime, stepMarker, wheelZoom, zoneAt, type LaneRect, type Zone,
} from '../timeline/timelineMath';
import { UI } from "../strings.ui";
import { TL } from "../strings.mem";
import { clampRange, formatByUnit, formatClock, formatMs, linearScale, moveRange, niceCeil, timeToPx, zoomRange, pxToTime, type Domain } from '../ui/kit/chartMath';
import { colorOf, prepare, useCanvasBox } from '../ui/kit/charts';
import { ExplainPopover, KpIcon } from '../ui/kit/kit';

const HEIGHT = 168;
const AXIS_H = 16;
const PAD_L = 6;
const PAD_R = 6;
const TOOLTIP_FONT = '11px system-ui, sans-serif';

interface Palette { text: string; grid: string; accent: string; cpu: string; idle: string; gc: string; alloc: string; exc: string; lock: string; bad: string; popup: string; border: string }
const readPalette = (el: Element): Palette => ({
  text: colorOf(el, '--text'), grid: colorOf(el, '--border-subtle'), accent: colorOf(el, '--accent'), cpu: colorOf(el, '--prof-cpu'), idle: colorOf(el, '--prof-idle'), gc: colorOf(el, '--prof-gc'),
  alloc: colorOf(el, '--prof-alloc'), exc: colorOf(el, '--prof-exc'), lock: colorOf(el, '--prof-lock'), bad: colorOf(el, '--prof-bad'), popup: colorOf(el, '--bg-popup'), border: colorOf(el, '--border'),
});

interface Data { series: Record<string, Series>; markers: MarkerRow[] }

function lineMax(list: (Series | undefined)[]): number {
  let m = 0;
  for (const s of list) if (s) for (let i = 0; i < s.v.length; i++) { const v = s.v[i]; if (v !== null && v !== undefined && v > m) m = v; }
  return niceCeil(m);
}

function drawLine(ctx: CanvasRenderingContext2D, s: Series | undefined, lane: LaneRect, x: (t: number) => number, top: number, color: string, fill: boolean): void {
  if (!s || s.t.length === 0) return;
  const y0 = lane.top + lane.height;
  ctx.beginPath();
  let open = false; let firstX = 0; let lastX = 0;
  for (let i = 0; i < s.t.length; i++) {
    const v = s.v[i];
    if (v === null || v === undefined) { open = false; continue; }
    const px = x(s.t[i]!); const py = y0 - Math.min(1, v / top) * (lane.height - 2);
    if (!open) { ctx.moveTo(px, py); open = true; firstX = px; } else ctx.lineTo(px, py);
    lastX = px;
  }
  ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
  if (fill && open) { ctx.lineTo(lastX, y0); ctx.lineTo(firstX, y0); ctx.closePath(); ctx.globalAlpha = 0.16; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; }
}

/**
 * The master timeline: one canvas with four lanes (busy threads, memory, allocation rate, events), shown for every view once a
 * recording is open. Drag = select a time range (`useTimeRange`), drag the edges / the body to resize / move it, double-click or `0`
 * resets, wheel zooms the visible window (data is re-queried with a debounce), click a marker to open that event in its page.
 * One rAF is scheduled only when something changed; nothing runs while the strip is idle.
 */
export default function MasterTimeline() {
  const session = useSessions((s) => s.selected);
  const stored = useTimeline();
  const bookmarks = useRecording((s) => s.bookmarks);
  const range = useTimeRange((s) => s.range);
  const setRange = useTimeRange((s) => s.set);
  const setView = useProfilerUi((s) => s.setView);
  const focus = useFocus((s) => s.focus);
  const sessionId = session?.sessionId ?? null;
  const durationMs = Math.max(1, stored.durationMs || session?.durationMs || 1);
  const full = useMemo<Domain>(() => ({ from: 0, to: durationMs }), [durationMs]);
  const [view, setViewport] = useState<Domain>(full);
  const [detail, setDetail] = useState<Data | null>(null);
  const [status, setStatus] = useState('');

  // The strip loads its own data when the Overview has not (or the session changed).
  useEffect(() => {
    if (!sessionId || stored.sessionId === sessionId) return;
    let dead = false;
    void (async () => {
      try {
        const paths = await getPaths();
        const ctx = useRecording.getState().context;
        const q = new RuntimeQueries(profilerHost, { sessionId, ...paths }, { userModules: ctx?.userModules ?? null, outputDirs: ctx?.outputDirs ?? null });
        const tl = await q.timeline(1000);
        const mk = await q.markers({ limit: 500 });
        if (!dead) useTimeline.getState().set(sessionId, tl.series ?? [], mk.rows, session?.durationMs ?? 0);
      } catch { /* the strip stays empty; the pages show their own errors */ }
    })();
    return () => { dead = true; };
  }, [sessionId, stored.sessionId, session?.durationMs]);

  useEffect(() => { setViewport(full); setDetail(null); }, [full, sessionId]);

  // Zooming re-queries the visible window (debounced, one request at a time).
  useEffect(() => {
    if (!sessionId || isFullDomain(view, full)) { setDetail(null); return; }
    let dead = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const paths = await getPaths();
          const q = new RuntimeQueries(profilerHost, { sessionId, ...paths }, { range: { fromMs: view.from, toMs: view.to } });
          const tl = await q.timeline(1000);
          const mk = await q.markers({ limit: 500 });
          if (!dead) { const m: Record<string, Series> = {}; for (const s of tl.series ?? []) m[s.id] = s; setDetail({ series: m, markers: mk.rows }); }
        } catch { /* keep the coarse data */ }
      })();
    }, 250);
    return () => { dead = true; clearTimeout(timer); };
  }, [view, full, sessionId]);

  const data = useMemo<Data>(() => {
    const markers = (detail?.markers ?? stored.markers).concat(bookmarks.map((t) => ({ kind: 'bookmark' as const, startMs: t, durationMs: 0, count: 1, label: UI.live.mark })));
    return { series: detail?.series ?? stored.series, markers };
  }, [detail, stored.series, stored.markers, bookmarks]);

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h, dpr } = useCanvasBox(wrap, HEIGHT);
  const live = useRef({ data, view, range, w, h, dpr, full });
  live.current = { data, view, range, w, h, dpr, full };
  const palette = useRef<Palette | null>(null);
  const raf = useRef(0);
  const hover = useRef<number | null>(null);
  const drag = useRef<{ zone: Zone; startT: number; start: TimeRange | null; now: TimeRange | null; moved: boolean; startPx: number } | null>(null);
  const kbMarker = useRef<MarkerRow | null>(null);

  const draw = useCallback((): void => {
    raf.current = 0;
    const c = canvas.current;
    const L = live.current;
    if (!c || L.w < 80) return;
    const ctx = prepare(c, L.w, L.h, L.dpr);
    if (!ctx) return;
    const P = (palette.current ??= readPalette(c));
    const plotW = Math.max(1, L.w - PAD_L - PAD_R);
    const d = L.view;
    const x = linearScale(d.from, d.to, PAD_L, PAD_L + plotW);
    const lanes = layoutLanes(L.h - AXIS_H);
    const S = L.data.series;
    ctx.font = '10px system-ui, sans-serif'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    // lane backgrounds + labels
    for (const lane of lanes) { ctx.fillStyle = P.grid; ctx.globalAlpha = 0.35; ctx.fillRect(PAD_L, lane.top, plotW, lane.height); ctx.globalAlpha = 1; }
    const label = (lane: LaneRect, text: string): void => { ctx.fillStyle = P.text; ctx.globalAlpha = 0.7; ctx.fillText(text, PAD_L + 4, lane.top + 2); ctx.globalAlpha = 1; };
    ctx.save(); ctx.beginPath(); ctx.rect(PAD_L, 0, plotW, L.h - AXIS_H); ctx.clip();
    // selection under the lines
    const sel = drag.current?.now ?? L.range;
    if (sel) {
      const a = timeToPx(sel.fromMs, PAD_L, plotW, d); const b = timeToPx(sel.toMs, PAD_L, plotW, d);
      ctx.globalAlpha = 0.16; ctx.fillStyle = P.accent; ctx.fillRect(a, 0, Math.max(1, b - a), L.h - AXIS_H); ctx.globalAlpha = 1;
      ctx.fillStyle = P.accent; ctx.fillRect(a, 0, 2, L.h - AXIS_H); ctx.fillRect(b - 2, 0, 2, L.h - AXIS_H);
    }
    // lane 0: busy threads (UI vs others), else overall CPU
    const [cpuLane, memLane, allocLane, evLane] = lanes as [LaneRect, LaneRect, LaneRect, LaneRect];
    if (S['cpu.ui']) {
      const top = lineMax([S['cpu.ui'], S['cpu.other'], S['cpu.pool']]);
      drawLine(ctx, S['cpu.other'], cpuLane, x, top, P.idle, false);
      drawLine(ctx, S['cpu.pool'], cpuLane, x, top, P.alloc, false);
      drawLine(ctx, S['cpu.ui'], cpuLane, x, top, P.cpu, true);
      label(cpuLane, TL.laneBusy);
    } else { drawLine(ctx, S.cpu, cpuLane, x, 100, P.cpu, true); label(cpuLane, TL.laneCpu); }
    // lane 1: memory (working set + GC heap share one scale)
    const memTop = lineMax([S.workingSet, S.gcHeap]);
    drawLine(ctx, S.workingSet, memLane, x, memTop, P.idle, false);
    drawLine(ctx, S.gcHeap, memLane, x, memTop, P.gc, true);
    label(memLane, TL.laneMemory);
    // lane 2: allocation rate (estimate)
    drawLine(ctx, S.allocRate, allocLane, x, lineMax([S.allocRate]), P.alloc, true);
    label(allocLane, TL.laneAlloc);
    // lane 3: events
    label(evLane, TL.laneEvents);
    const bandH = (evLane.height - 12) / 3;
    for (const m of L.data.markers) {
      if (m.startMs + m.durationMs < d.from || m.startMs > d.to) continue;
      const mx = x(m.startMs);
      const mw = Math.max(2, x(m.startMs + m.durationMs) - mx);
      if (m.kind === 'freeze') { ctx.fillStyle = P.bad; ctx.globalAlpha = 0.85; ctx.fillRect(mx, 0, mw, L.h - AXIS_H); ctx.globalAlpha = 1; continue; }
      if (m.kind === 'gc') { ctx.fillStyle = P.gc; ctx.fillRect(mx, evLane.top + 12, mw, bandH - 1); }
      else if (m.kind === 'exception') { ctx.fillStyle = P.exc; ctx.fillRect(mx, evLane.top + 12 + bandH, Math.max(2, mw), bandH - 1); }
      else if (m.kind === 'contention') { ctx.fillStyle = P.lock; ctx.fillRect(mx, evLane.top + 12 + 2 * bandH, mw, bandH - 1); }
      else { // snapshot flag / bookmark: a dashed line through every lane with a flag on top
        ctx.strokeStyle = m.kind === 'snapshot' ? P.accent : P.text; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(Math.round(mx) + 0.5, 0); ctx.lineTo(Math.round(mx) + 0.5, L.h - AXIS_H); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = m.kind === 'snapshot' ? P.accent : P.text; ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx + 8, 3); ctx.lineTo(mx, 7); ctx.closePath(); ctx.fill();
      }
    }
    const km = kbMarker.current;
    if (km) { ctx.strokeStyle = P.text; ctx.lineWidth = 2; ctx.strokeRect(x(km.startMs) - 3, 0, Math.max(2, x(km.startMs + km.durationMs) - x(km.startMs)) + 6, L.h - AXIS_H); }
    ctx.restore();
    // axis
    ctx.fillStyle = P.text; ctx.globalAlpha = 0.7; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    const ticks = Math.max(2, Math.min(8, Math.floor(plotW / 90)));
    for (const t of axisTicks(d, ticks)) ctx.fillText(formatClock(t), Math.min(L.w - 14, Math.max(14, x(t))), L.h - AXIS_H + 3);
    ctx.globalAlpha = 1;
    // hover read-out across lanes
    const hx = hover.current;
    if (hx !== null && !drag.current) {
      const t = pxToTime(hx, PAD_L, plotW, d);
      const lines: string[] = [formatClock(t)];
      const at = (id: string, name: string, unit: string): void => { const s = S[id]; if (!s) return; const i = nearestTime(s.t, t); const v = i >= 0 ? s.v[i] : null; if (v !== null && v !== undefined) lines.push(`${name}: ${formatByUnit(v, unit)}`); };
      at('cpu.ui', TL.uiThread, S['cpu.ui']?.unit ?? ''); at('cpu.other', TL.otherThreads, S['cpu.other']?.unit ?? ''); if (!S['cpu.ui']) at('cpu', 'CPU', '%');
      at('workingSet', TL.workingSet, 'bytes'); at('gcHeap', TL.gcHeap, 'bytes'); at('allocRate', TL.allocRate, 'bytes/s');
      const near = hitMarker(L.data.markers, hx, PAD_L, plotW, d, 6);
      if (near) lines.push(`${MARKER_NAME[near.kind]}: ${near.label}${near.durationMs > 0 ? ` · ${formatMs(near.durationMs)}` : ''}`);
      const lx = Math.round(hx) + 0.5;
      ctx.strokeStyle = P.text; ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, L.h - AXIS_H); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.font = TOOLTIP_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let tw = 0; for (const l of lines) tw = Math.max(tw, ctx.measureText(l).width); tw += 12;
      const th = lines.length * 15 + 6;
      const bx = lx + 10 + tw > L.w ? lx - 10 - tw : lx + 10;
      ctx.fillStyle = P.popup; ctx.strokeStyle = P.border; ctx.fillRect(bx, 4, tw, th); ctx.strokeRect(bx + 0.5, 4.5, tw - 1, th - 1);
      ctx.fillStyle = P.text; lines.forEach((l, i) => ctx.fillText(l, bx + 6, 4 + 11 + i * 15));
    }
  }, []);

  const schedule = useCallback((): void => { if (!raf.current) raf.current = requestAnimationFrame(draw); }, [draw]);
  useEffect(() => { palette.current = null; schedule(); }, [data, view, range, w, h, dpr, schedule, stored.collapsed]);
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; }, []);

  const plotW = Math.max(1, w - PAD_L - PAD_R);
  const px = (e: { clientX: number }): number => e.clientX - (canvas.current?.getBoundingClientRect().left ?? 0);
  const tOf = (p: number): number => pxToTime(p, PAD_L, plotW, live.current.view);

  const openMarker = useCallback((m: MarkerRow): void => {
    setStatus(`${MARKER_NAME[m.kind]}: ${m.label}`);
    if (m.kind === 'bookmark') { setRange({ fromMs: Math.max(0, m.startMs - 500), toMs: m.startMs + 500 }); return; }
    focus({ kind: m.kind, startMs: m.startMs, durationMs: m.durationMs, label: m.label });
    const target = MARKER_VIEW[m.kind];
    if (target) setView(target);
  }, [focus, setRange, setView]);

  const down = (e: RPointerEvent): void => {
    canvas.current?.setPointerCapture?.(e.pointerId);
    const p = px(e);
    const zone = zoneAt(p, live.current.range, PAD_L, plotW, live.current.view);
    drag.current = { zone, startT: tOf(p), start: live.current.range, now: null, moved: false, startPx: p };
    hover.current = null;
  };
  const move = (e: RPointerEvent): void => {
    const p = px(e);
    const dr = drag.current;
    if (dr) {
      if (Math.abs(p - dr.startPx) > 3) dr.moved = true;
      if (dr.moved) { dr.now = applyDrag(dr.zone, dr.start, dr.startT, tOf(p), live.current.full, 50); schedule(); }
      return;
    }
    hover.current = p >= PAD_L && p <= PAD_L + plotW ? p : null;
    const c = canvas.current;
    if (c) {
      const hit = hover.current !== null ? hitMarker(live.current.data.markers, p, PAD_L, plotW, live.current.view, 6) : null;
      const zone = zoneAt(p, live.current.range, PAD_L, plotW, live.current.view);
      c.style.cursor = hit ? 'pointer' : zone === 'left' || zone === 'right' ? 'ew-resize' : zone === 'move' ? 'grab' : 'crosshair';
    }
    schedule();
  };
  const up = (e: RPointerEvent): void => {
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    const p = px(e);
    if (!dr.moved) {
      const hit = hitMarker(live.current.data.markers, p, PAD_L, plotW, live.current.view, 6);
      if (hit) openMarker(hit); else if (live.current.range) setRange(null);
    } else setRange(dr.now);
    schedule();
  };
  const leave = (): void => { hover.current = null; schedule(); };
  const reset = (): void => { setRange(null); setViewport(live.current.full); kbMarker.current = null; };

  // Wheel zoom needs a non-passive listener to keep the page from scrolling.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const p = e.clientX - c.getBoundingClientRect().left;
      setViewport((v) => wheelZoom(v, pxToTime(p, PAD_L, Math.max(1, live.current.w - PAD_L - PAD_R), v), e.deltaY, live.current.full));
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [stored.collapsed]);

  const key = (e: RKeyboardEvent): void => {
    const L = live.current;
    const cur = L.range ?? { fromMs: L.view.from, toMs: L.view.to };
    const step = (cur.toMs - cur.fromMs) * 0.1;
    if (e.key === 'ArrowLeft') { e.preventDefault(); setRange(moveRange(cur, -step, L.full)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setRange(moveRange(cur, step, L.full)); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); setRange(zoomRange(cur, 0.5, L.full)); }
    else if (e.key === '-') { e.preventDefault(); setRange(L.range ? clampRange(zoomRange(cur, 2, L.full), L.full) : null); }
    else if (e.key === '0') { e.preventDefault(); e.stopPropagation(); reset(); }
    else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); setViewport((v) => (L.range ? { from: Math.max(L.full.from, L.range.fromMs), to: Math.min(L.full.to, L.range.toMs) } : v)); }
    else if (e.key === '.' || e.key === ',') {
      e.preventDefault();
      const m = stepMarker(L.data.markers, kbMarker.current?.startMs ?? null, e.key === '.' ? 1 : -1);
      if (m) { kbMarker.current = m; setStatus(`${MARKER_NAME[m.kind]}: ${m.label} (${formatMs(m.startMs)})`); schedule(); }
    } else if (e.key === 'Enter' && kbMarker.current) { e.preventDefault(); openMarker(kbMarker.current); }
  };

  if (!session) return null;
  const zoomed = !isFullDomain(view, full);
  return (
    <div className="kp-timeline" data-collapsed={stored.collapsed || undefined}>
      <div className="kp-timeline-head">
        <span>
          <button type="button" className="kp-link kp-tl-toggle" aria-expanded={!stored.collapsed} onClick={() => stored.setCollapsed(!stored.collapsed)}>
            <KpIcon name="chevron" size={11} /> {UI.overview.timeline}
          </button>{' '}
          <ExplainPopover text={TL.help} />
        </span>
        <span className="kp-tl-info">
          {zoomed && <>{TL.zoom(formatMs(view.from), formatMs(view.to))} · <button type="button" className="kp-link" onClick={() => setViewport(full)}>{TL.resetZoom}</button> · </>}
          {range ? <>{formatMs(range.fromMs)} – {formatMs(range.toMs)} · <button type="button" className="kp-link" onClick={() => setRange(null)}>{TL.clear}</button></> : <span>{formatMs(durationMs)}</span>}
        </span>
      </div>
      {!stored.collapsed && (
        <div className="kp-chart kp-master" ref={wrap} style={{ height: HEIGHT }} role="group" tabIndex={0} onKeyDown={key} aria-label={TL.aria} aria-describedby="kp-tl-keys">
          <canvas ref={canvas} style={{ width: w, height: h, touchAction: 'none' }} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={leave} onDoubleClick={reset} />
          <span className="kp-sr" id="kp-tl-keys">{TL.keys}</span>
          <span className="kp-sr" role="status">{status}</span>
        </div>
      )}
      {!stored.collapsed && (
        <ul className="kp-tl-legend" aria-label={TL.legend}>
          <li><i style={{ background: 'var(--prof-cpu)' }} />{TL.uiThread}</li><li><i style={{ background: 'var(--prof-idle)' }} />{TL.otherThreads}</li>
          <li><i style={{ background: 'var(--prof-gc)' }} />GC</li><li><i style={{ background: 'var(--prof-exc)' }} />{MARKER_NAME.exception}</li><li><i style={{ background: 'var(--prof-lock)' }} />{MARKER_NAME.contention}</li>
          <li><i style={{ background: 'var(--prof-bad)' }} />{MARKER_NAME.freeze}</li><li><i style={{ background: 'var(--accent)' }} />{MARKER_NAME.snapshot}</li>
        </ul>
      )}
      {stored.collapsed && <Button size="sm" variant="ghost" className="kp-sr" onClick={() => stored.setCollapsed(false)}>{TL.expand}</Button>}
    </div>
  );
}
