import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { showContextMenu, menuSeparator, type MenuItem } from '@/ui/menuStore';
import { writeClipboard } from '@/ui/clipboard';
import { useLayout } from '@/state/layout.store';
import { copyPreviewImage } from './exportImage';
import { sessionManager } from './runtime';
import { getSession, patchSession, sessionKey, useSession } from './sessions';
import { frameThrottle } from './frameThrottle';
import { elementLabel, nextInChain, smallestAt, uidAtPoint } from './store';
import { clamp, fitZoom, MARGIN, MAX_ZOOM, MIN_ZOOM, stageSizes, stepZoom } from './viewMath';

const MAX_BOUNDS = 1500;

/** Pannable / zoomable picture of ONE session + overlays. Image CSS size = pixels / devicePixelRatio × zoom (1 image pixel = 1 device pixel at 100 %). */
export const PreviewCanvas = memo(function PreviewCanvas({ path }: { path: string }) {
  const key = sessionKey(path);
  const image = useSession(path, (s) => s.image);
  const zoomMode = useSession(path, (s) => s.zoomMode);
  const zoomVal = useSession(path, (s) => s.zoom);
  const background = useSession(path, (s) => s.background);
  const status = useSession(path, (s) => s.status);
  const stale = useSession(path, (s) => s.stale);
  const showHover = useSession(path, (s) => s.showHover);
  const showBounds = useSession(path, (s) => s.showBounds);
  const showGrid = useSession(path, (s) => s.showGrid);
  const showRulers = useSession(path, (s) => s.showRulers);
  const index = useSession(path, (s) => s.index);
  const elements = useSession(path, (s) => s.elements);
  const hoverUid = useSession(path, (s) => s.hoverUid);
  const caretUid = useSession(path, (s) => s.caretUid);
  const selectedUid = useSession(path, (s) => s.selectedUid);
  const outlineUid = useSession(path, (s) => s.outlineUid);
  const panX = useSession(path, (s) => s.panX);
  const panY = useSession(path, (s) => s.panY);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cross, setCross] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; px: number; py: number; moved: boolean } | null>(null);
  const lastPoint = useRef<{ dx: number; dy: number } | null>(null);
  const [panning, setPanning] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = (): void => {
      const s = { w: el.clientWidth, h: el.clientHeight };
      stageSizes.set(key, s);
      setSize(s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { ro.disconnect(); stageSizes.delete(key); };
  }, [key]);

  const dpr = window.devicePixelRatio || 1;
  const baseW = image ? image.pixelWidth / dpr : 0;
  const baseH = image ? image.pixelHeight / dpr : 0;
  const fit = fitZoom(size.w, size.h, baseW, baseH);
  const z = zoomMode === 'fit' ? Math.max(MIN_ZOOM, fit) : zoomMode === '100' ? 1 : zoomMode === '200' ? 2 : zoomVal;
  const w = baseW * z;
  const h = baseH * z;
  const place = (v: number, boxLen: number, len: number): number => (len + MARGIN * 2 <= boxLen || zoomMode === 'fit' ? (boxLen - len) / 2 : clamp(v, boxLen - len - MARGIN, MARGIN));
  const x = place(panX, size.w, w);
  const y = place(panY, size.h, h);
  const k = image ? (image.scale / dpr) * z : 1; // CSS px per DIP
  const live = useRef({ x, y, z, k, w, h });
  live.current = { x, y, z, k, w, h };

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent): void => {
      const L = live.current;
      e.preventDefault();
      if (e.ctrlKey) {
        const r = el.getBoundingClientRect();
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const nz = clamp(L.z * Math.pow(1.0015, -e.deltaY), MIN_ZOOM, MAX_ZOOM);
        const ix = (px - L.x) / L.z;
        const iy = (py - L.y) / L.z;
        sessionManager.setPan(path, px - ix * nz, py - iy * nz);
        sessionManager.setView(path, { zoomMode: 'custom', zoom: nz });
      } else sessionManager.setPan(path, L.x - (e.shiftKey ? e.deltaY : e.deltaX), L.y - (e.shiftKey ? 0 : e.deltaY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [path]);

  const toDip = (e: { clientX: number; clientY: number }): { dx: number; dy: number; px: number; py: number } => {
    const r = box.current?.getBoundingClientRect();
    const L = live.current;
    const px = e.clientX - (r?.left ?? 0);
    const py = e.clientY - (r?.top ?? 0);
    return { px, py, dx: (px - L.x) / L.k, dy: (py - L.y) / L.k };
  };

  const track = useRef<(p: { px: number; py: number; dx: number; dy: number }) => void>(() => undefined);
  track.current = (p) => {
    if (showRulers) setCross({ x: p.px, y: p.py, dx: p.dx, dy: p.dy });
    if (showHover || showBounds) {
      const uid = smallestAt(elements, p.dx, p.dy);
      if (uid !== getSession(key)?.hoverUid) patchSession(key, { hoverUid: uid });
    }
  };
  const hoverFrame = useMemo(() => frameThrottle((p: { px: number; py: number; dx: number; dy: number }) => track.current(p)), []);
  useEffect(() => () => hoverFrame.cancel(), [hoverFrame]);

  const onDown = (e: RPointerEvent): void => {
    if (e.button !== 0) return;
    box.current?.focus({ preventScroll: true });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, px: live.current.x, py: live.current.y, moved: false };
  };
  const onMove = (e: RPointerEvent): void => {
    const d = drag.current;
    if (d) {
      if (!d.moved && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 4) {
        d.moved = true;
        setPanning(true);
      }
      if (d.moved) sessionManager.setPan(path, d.px + e.clientX - d.sx, d.py + e.clientY - d.sy);
      return;
    }
    if (!image) return;
    const p = toDip(e);
    lastPoint.current = { dx: p.dx, dy: p.dy };
    hoverFrame(p);
  };
  const onUp = (e: RPointerEvent): void => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d && !d.moved && image) {
      const p = toDip(e);
      lastPoint.current = { dx: p.dx, dy: p.dy };
      void sessionManager.clickAt(path, p.dx, p.dy, e.ctrlKey || e.metaKey ? 'tag' : 'element', e.altKey);
    }
  };
  const onDouble = (e: React.MouseEvent): void => {
    if (!image) return;
    const p = toDip(e);
    void sessionManager.clickAt(path, p.dx, p.dy, 'attribute');
  };

  const onKey = (e: React.KeyboardEvent): void => {
    const L = live.current;
    const step = e.shiftKey ? 120 : 40;
    const zoomAround = (nz: number): void => {
      const cx = size.w / 2;
      const cy = size.h / 2;
      sessionManager.setPan(path, cx - ((cx - L.x) / L.z) * nz, cy - ((cy - L.y) / L.z) * nz);
      sessionManager.setView(path, { zoomMode: 'custom', zoom: nz });
    };
    switch (e.key) {
      case '+': case '=': zoomAround(stepZoom(L.z, 1)); break;
      case '-': case '_': zoomAround(stepZoom(L.z, -1)); break;
      case '0': sessionManager.setView(path, { zoomMode: 'fit' }); sessionManager.setPan(path, 0, 0); break;
      case '1': sessionManager.setView(path, { zoomMode: '100' }); sessionManager.setPan(path, 0, 0); break;
      case 'ArrowLeft': sessionManager.setPan(path, L.x + step, L.y); break;
      case 'ArrowRight': sessionManager.setPan(path, L.x - step, L.y); break;
      case 'ArrowUp': sessionManager.setPan(path, L.x, L.y + step); break;
      case 'ArrowDown': sessionManager.setPan(path, L.x, L.y - step); break;
      case 'Escape': sessionManager.select(path, null); patchSession(key, { hoverUid: null }); break;
      case 'Tab': {
        const p = lastPoint.current;
        if (!p) return;
        const chain = uidAtPoint(elements, p.dx, p.dy).chain.filter((u) => sessionManager.liveIndex(path)?.spans.has(u));
        const next = nextInChain(chain, getSession(key)?.selectedUid ?? null, e.shiftKey);
        if (!next) return;
        void sessionManager.reveal(path, next, 'element');
        break;
      }
      default: return;
    }
    e.preventDefault();
  };

  const onContext = (e: React.MouseEvent): void => {
    if (!image) return;
    const p = toDip(e);
    const uid = smallestAt(elements, p.dx, p.dy) ?? selectedUid;
    const span = uid ? sessionManager.liveIndex(path)?.spans.get(uid) : undefined;
    const items: MenuItem[] = [
      { id: 'goto', label: 'Go to XAML', disabled: !span, run: () => uid && void sessionManager.reveal(path, uid, 'element') },
      { id: 'copyxaml', label: 'Copy Element XAML', disabled: !span, run: () => { const t = uid ? sessionManager.elementText(path, uid) : null; if (t) void writeClipboard(t); } },
      { id: 'copyimg', label: 'Copy as Image', run: () => void copyPreviewImage(path) },
      menuSeparator('c1'),
      { id: 'isolate', label: 'Isolate Element', disabled: !span, run: () => span && sessionManager.isolate(path, { line: span.startLine, col: span.startCol, label: elementLabel(index?.byUid.get(uid ?? '')) }) },
      { id: 'structure', label: 'Show in Structure', disabled: !span, run: () => { useLayout.getState().showToolWindow('structure'); if (uid) void sessionManager.reveal(path, uid, 'tag'); } },
    ];
    showContextMenu(e, items);
  };

  const rect = (uid: string | null): { left: number; top: number; width: number; height: number } | null => {
    const el = uid ? index?.byUid.get(uid) : undefined;
    return el ? { left: el.x * k, top: el.y * k, width: Math.max(1, el.w * k), height: Math.max(1, el.h * k) } : null;
  };
  const hov = showHover ? rect(hoverUid) : null;
  const hovEl = hoverUid ? index?.byUid.get(hoverUid) : undefined;
  const gridStep = useMemo(() => (k * 10 >= 8 ? 10 : k * 50 >= 8 ? 50 : 100) * k, [k]);
  const bounds = showBounds ? elements.slice(0, MAX_BOUNDS) : null;
  const blocks = (uid: string | null, kind: string): React.ReactNode => {
    const r = rect(uid);
    return r ? <div className="xp-ov" data-k={kind} style={r} /> : null;
  };

  return (
    <div
      ref={box} className="xp-stage" data-pan={panning ? 1 : undefined} role="img" aria-label="XAML preview" tabIndex={0}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble} onKeyDown={onKey} onContextMenu={onContext}
      onPointerLeave={() => { hoverFrame.cancel(); if (!drag.current) { patchSession(key, { hoverUid: null }); setCross(null); } }}
    >
      {image && (
        <div className={`xp-img-wrap xp-bg-${background}`} data-dim={status === 'offline' || status === 'error' ? 1 : undefined} style={{ transform: `translate(${x}px, ${y}px)`, width: w, height: h }}>
          <img src={image.url} alt="" draggable={false} style={{ imageRendering: z >= 1.75 ? 'pixelated' : 'auto' }} />
          {showGrid && <div className="xp-grid" style={{ backgroundImage: 'linear-gradient(to right, rgba(128,128,128,.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(128,128,128,.35) 1px, transparent 1px)', backgroundSize: `${gridStep}px ${gridStep}px` }} />}
          {bounds && (
            <svg className="xp-grid" width={w} height={h}>
              {bounds.map((e) => <rect key={`${e.uid}:${e.x}:${e.y}`} x={e.x * k + 0.5} y={e.y * k + 0.5} width={Math.max(1, e.w * k - 1)} height={Math.max(1, e.h * k - 1)} fill="none" stroke="rgba(53,146,255,.55)" strokeWidth="1" strokeDasharray="3 2" />)}
            </svg>
          )}
          {blocks(outlineUid, 'outline')}
          {blocks(caretUid, 'caret')}
          {blocks(selectedUid, 'selected')}
          {hov && (
            <div className="xp-ov" data-k="hover" style={hov}>
              <span className="xp-label" style={{ left: -1, top: hov.top < 16 ? 16 : 0 }}>{elementLabel(hovEl)}</span>
            </div>
          )}
          {showRulers && cross && <><div className="xp-cross-x" style={{ top: cross.y - y }} /><div className="xp-cross-y" style={{ left: cross.x - x }} /></>}
        </div>
      )}
      <div className="xp-chip">
        {status === 'rendering' && <span className="xp-badge">Rendering…</span>}
        {stale && status !== 'rendering' && <span className="xp-badge" data-k="warn">Out of date</span>}
        {status === 'offline' && <span className="xp-badge" data-k="err">Host offline</span>}
        {status === 'error' && image && <span className="xp-badge" data-k="err">Last good picture</span>}
      </div>
      {showRulers && cross && image && <div className="xp-chip" style={{ top: 'auto', bottom: 6 }}><span className="xp-badge">{Math.round(cross.dx)}, {Math.round(cross.dy)} DIP · {Math.round(cross.dx * image.scale)}, {Math.round(cross.dy * image.scale)} px</span></div>}
    </div>
  );
});
