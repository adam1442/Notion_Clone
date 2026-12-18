import { useEffect } from 'react';
import { writeClipboard } from '@/ui/clipboard';
import { closeHover, hideSoon, keepHover, pinHover, unpin, useDataTips, type Tip } from './dataTip';
import { useDebugUi } from './uiStore';
import { useDebug } from './state';
import { useWatches } from './watches';
import { VarRow } from './VariableTree';

function TipView({ tip }: { tip: Tip }) {
  const left = Math.max(4, Math.min(tip.x, window.innerWidth - 440));
  const pos = tip.above ? { left, bottom: Math.max(4, window.innerHeight - tip.lineTop - 1) } : { left, top: Math.max(4, Math.min(tip.y, window.innerHeight - 120)) };
  const r = tip.result;
  const local = useDebug((s) => s.scopes.length > 0 && !tip.expr.includes('.') && !tip.expr.includes('['));
  return (
    <div className="debug-tip" style={pos} onMouseEnter={keepHover} onMouseLeave={() => { if (!tip.pinned) hideSoon(); }} role="dialog" aria-label={`Value of ${tip.expr}`}>
      <div className="debug-tip-bar">
        <span className="debug-dim">{tip.pinned ? 'Pinned' : 'Data tip'} · Esc closes</span>
        <span>
          {!tip.pinned && <button title="Pin (keep open)" onClick={pinHover}>📌</button>}
          {r && <button title="Copy value" onClick={() => void writeClipboard(r.result)}>⧉</button>}
          <button title="Add to Watches" onClick={() => useWatches.getState().add(tip.expr)}>👁</button>
          {local && <button title="Show in Variables tree" onClick={() => { useDebugUi.getState().flash(tip.expr); closeHover(); }}>☰</button>}
          <button title="Close" onClick={() => tip.pinned ? unpin(tip.id) : closeHover()}>✕</button>
        </span>
      </div>
      <div className="debug-tip-body">
        <VarRow name={tip.expr} value={r?.result ?? ''} type={r?.type} reference={r?.variablesReference ?? 0} loading={tip.state === 'loading'} error={tip.state === 'error' ? tip.error : undefined} />
      </div>
    </div>
  );
}
export function DataTipHost() {
  const hover = useDataTips((s) => s.hover); const pinned = useDataTips((s) => s.pinned);
  useEffect(() => {
    if (!hover) return;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') closeHover(); };
    window.addEventListener('keydown', onKey, true); return () => window.removeEventListener('keydown', onKey, true);
  }, [hover]);
  return <>{pinned.map((t) => <TipView key={t.id} tip={t} />)}{hover && <TipView key={hover.id} tip={hover} />}</>;
}
