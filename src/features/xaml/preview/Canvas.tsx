import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { previewController } from './controller';
import { elementLabel, patchPreview, usePreview, uidAtPoint } from './store';

const MARGIN = 12;
const MAX_BOUNDS = 1500;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Pannable / zoomable picture + overlays. Image CSS size = pixels / devicePixelRatio × zoom (1 image pixel = 1 device pixel at 100 %). */
export const PreviewCanvas = memo(function PreviewCanvas() {
  const image = usePreview((s) => s.image);
  const zoomMode = usePreview((s) => s.zoomMode);
  const zoomVal = usePreview((s) => s.zoom);
  const background = usePreview((s) => s.background);
  const status = usePreview((s) => s.status);
  const stale = usePreview((s) => s.stale);
  const showHover = usePreview((s) => s.showHover);
  const showBounds = usePreview((s) => s.showBounds);
  const showGrid = usePreview((s) => s.showGrid);
  const showRulers = usePreview((s) => s.showRulers);
  const index = usePreview((s) => s.index);
  const elements = usePreview((s) => s.elements);
  const hoverUid = usePreview((s) => s.hoverUid);
  const caretUid = usePreview((s) => s.caretUid);
  const selectedUid = usePreview((s) => s.selectedUid);
  const outlineUid = usePreview((s) => s.outlineUid);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cross, setCross] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; px: number; py: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dpr = window.devicePixelRatio || 1;
  const baseW = image ? image.pixelWidth / dpr : 0;
  const baseH = image ? image.pixelHeight / dpr : 0;
  const fit = baseW && size.w ? Math.min(1, (size.w - MARGIN * 2) / baseW, (size.h - MARGIN * 2) / baseH) : 1;
  const z = zoomMode === 'fit' ? Math.max(0.05, fit) : zoomMode === '100' ? 1 : zoomMode === '200' ? 2 : zoomVal;
  const w = baseW * z;
  const h = baseH * z;
  const place = (v: number, boxLen: number, len: number): number => (len + MARGIN * 2 <= boxLen || zoomMode === 'fit' ? (boxLen - len) / 2 : clamp(v, boxLen - len - MARGIN, MARGIN));
  const x = place(pan.x, size.w, w);
  const y = place(pan.y, size.h, h);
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
        const nz = clamp(L.z * Math.pow(1.0015, -e.deltaY), 0.05, 16);
        const ix = (px - L.x) / L.z;
        const iy = (py - L.y) / L.z;
        setPan({ x: px - ix * nz, y: py - iy * nz });
        patchPreview({ zoomMode: 'custom', zoom: nz });
      } else setPan({ x: L.x - (e.shiftKey ? e.deltaY : e.deltaX), y: L.y - (e.shiftKey ? 0 : e.deltaY) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const toDip = (e: { clientX: number; clientY: number }): { dx: number; dy: number; px: number; py: number } => {
    const r = box.current?.getBoundingClientRect();
    const L = live.current;
    const px = e.clientX - (r?.left ?? 0);
    const py = e.clientY - (r?.top ?? 0);
    return { px, py, dx: (px - L.x) / L.k, dy: (py - L.y) / L.k };
  };

  const onDown = (e: RPointerEvent): void => {
    if (e.button !== 0) return;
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
      if (d.moved) setPan({ x: d.px + e.clientX - d.sx, y: d.py + e.clientY - d.sy });
      return;
    }
    if (!image) return;
    const p = toDip(e);
    if (showRulers) setCross({ x: p.px, y: p.py, dx: p.dx, dy: p.dy });
    if (showHover || showBounds) {
      const uid = uidAtPoint(elements, p.dx, p.dy).uid;
      if (uid !== usePreview.getState().hoverUid) patchPreview({ hoverUid: uid });
    }
  };
  const onUp = (e: RPointerEvent): void => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d && !d.moved && image) {
      const p = toDip(e);
      void previewController.clickAt(p.dx, p.dy, e.ctrlKey || e.metaKey ? 'tag' : 'element');
    }
  };
  const onDouble = (e: RPointerEvent | React.MouseEvent): void => {
    if (!image) return;
    const p = toDip(e);
    void previewController.clickAt(p.dx, p.dy, 'attribute');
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
      ref={box} className="xp-stage" data-pan={panning ? 1 : undefined} role="img" aria-label="XAML preview"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble}
      onPointerLeave={() => { if (!drag.current) { patchPreview({ hoverUid: null }); setCross(null); } }}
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
      </div>
      {showRulers && cross && image && <div className="xp-chip" style={{ top: 'auto', bottom: 6 }}><span className="xp-badge">{Math.round(cross.dx)}, {Math.round(cross.dy)} DIP · {Math.round(cross.dx * image.scale)}, {Math.round(cross.dy * image.scale)} px</span></div>}
    </div>
  );
});
