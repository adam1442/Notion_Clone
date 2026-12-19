import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { writeClipboard } from '@/ui/clipboard';
import { cancelClose, closeHover, movePinned, pinHover, unpin, useDataTips, MAX_PINNED, type Tip } from './dataTip';
import { placeTip } from './tipGeometry';
import { displayValue } from './format';
import { useWatches } from './watches';
import { TipTree } from './TipTree';

const WIDTH = 420; const LONG = 300;

/** One popup view. Hover tips keep a constant React key so store updates change the contents in place. */
function TipView({ tip }: { tip: Tip }) {
  const el = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [tip.id]);
  const r = tip.result; const full = r?.result ?? '';
  const shown = !more && full.length > LONG ? `${full.slice(0, LONG)}…` : full;
  let style: CSSProperties;
  if (tip.pinned && tip.pos) style = { left: tip.pos.left, top: tip.pos.top, maxHeight: 420 };
  else { const p = placeTip(tip.anchor, window.innerWidth, window.innerHeight, WIDTH); style = { left: p.left, maxHeight: p.maxHeight, ...(p.above ? { bottom: p.edge } : { top: p.edge }) }; }
  const drag = useRef<{ x: number; y: number; left: number; top: number } | undefined>(undefined);
  const down = (e: RPointerEvent<HTMLDivElement>): void => {
    if (!tip.pinned || (e.target as Element).closest('button') || !el.current) return;
    const b = el.current.getBoundingClientRect(); drag.current = { x: e.clientX, y: e.clientY, left: b.left, top: b.top }; e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLDivElement>): void => {
    const d = drag.current; if (!d || !el.current) return;
    el.current.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, d.left + e.clientX - d.x))}px`; el.current.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, d.top + e.clientY - d.y))}px`;
  };
  const up = (): void => { if (!drag.current || !el.current) return; drag.current = undefined; movePinned(tip.id, { left: parseFloat(el.current.style.left), top: parseFloat(el.current.style.top) }); };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(el.current?.querySelectorAll<HTMLElement>('[data-vr]') ?? [])]; if (!rows.length) return;
    const i = rows.indexOf(document.activeElement as HTMLElement);
    rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus(); e.preventDefault();
  };
  return (
    <div ref={el} className={`debug-tip${tip.pinned ? ' pinned' : ''}${tip.stale ? ' stale' : ''}`} style={style} data-kk-datatip={tip.pinned ? 'pinned' : 'hover'} role="dialog" aria-label={`Value of ${tip.expr}`} tabIndex={-1}
      onMouseEnter={tip.pinned ? undefined : cancelClose} onKeyDown={onKey}>
      <div className="debug-tip-bar" onPointerDown={down} onPointerMove={move} onPointerUp={up} style={tip.pinned ? { cursor: 'move' } : undefined}>
        <span className="debug-dim">{tip.pinned ? 'Pinned — drag to move' : 'Data tip · Esc closes'}</span>
        <span>
          {!tip.pinned && <button title={`Pin (keep open, up to ${MAX_PINNED})`} onClick={pinHover}>📌</button>}
          <button title="Copy value" disabled={!r} onClick={() => void writeClipboard(full)}>⧉ value</button>
          <button title="Copy expression" onClick={() => void writeClipboard(tip.expr)}>⧉ expr</button>
          <button title="Add to Watches" onClick={() => useWatches.getState().add(tip.expr)}>👁 Watch</button>
          <button title="Close" onClick={() => tip.pinned ? unpin(tip.id) : closeHover(true)}>✕</button>
        </span>
      </div>
      <div className="debug-tip-head" dir="auto">
        <span className="debug-name">{tip.expr}</span>
        {tip.state === 'error' ? <span className="debug-err"> {tip.error}</span> : r ? <><span className="debug-eq"> = </span><span className="debug-val">{more ? full : displayValue(shown, r.type)}</span>{r.type && <span className="debug-type"> ({r.type})</span>}</> : <span className="debug-dim"> …</span>}
        {full.length > LONG && <button className="dl-link" onClick={() => setMore(!more)}>{more ? ' show less' : ' show more'}</button>}
      </div>
      {r && r.variablesReference > 0 && <div className="debug-tip-body" data-vr-root=""><TipTree key={tip.id} reference={r.variablesReference} expr={tip.expr} /></div>}
    </div>
  );
}

export function DataTipHost() {
  const hover = useDataTips((s) => s.hover); const pinned = useDataTips((s) => s.pinned);
  if (!hover && !pinned.length) return null;
  return createPortal(<>{pinned.map((t) => <TipView key={t.id} tip={t} />)}{hover && <TipView key="hover" tip={hover} />}</>, document.body);
}
