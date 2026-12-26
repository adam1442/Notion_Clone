import { memo, useEffect } from 'react';
import { Button } from '@/ui/Button';
import { history, useCpuStore } from '../../cpu/cpuStore';
import { friendlyName } from '../../cpu/names';
import { goToSource } from '../../cpu/sourceNav';
import { useFetch } from '../../cpu/useCpu';
import type { CallTreeRow } from '../../host/protocol';
import { CPU } from '../../strings.cpu';
import { formatMs, formatPercent } from '../../ui/kit/chartMath';
import { Delayed, EmptyState, InlineAlert, Skeleton } from '../../ui/kit/kit';
import { CodeBadge, HeatBar, MethodLabel, openMethodMenu, toSelected } from './parts';

const sum = (rows: readonly CallTreeRow[]): number => rows.reduce((t, r) => t + r.inclusiveMs, 0);

const Item = memo(function Item({ row, share, onOpen }: { row: CallTreeRow; share: number; onOpen(r: CallTreeRow): void }) {
  return (
    <li className="kp-cc-item" onDoubleClick={() => onOpen(row)} onContextMenu={(e) => { e.preventDefault(); openMethodMenu(e, toSelected(row.method, row.exclusiveMs, row.inclusiveMs)); }} data-tooltip={CPU.callers.open}>
      <HeatBar percent={share} />
      <MethodLabel method={row.method} />
      <span className="kp-num" data-strong>{formatPercent(share)}</span>
      <span className="kp-num kp-opt">{formatMs(row.inclusiveMs)}</span>
      <CodeBadge user={row.method.isUserCode} />
    </li>
  );
});

function Column({ title, rows, empty, onOpen }: { title: string; rows: readonly CallTreeRow[]; empty: string; onOpen(r: CallTreeRow): void }) {
  const total = sum(rows);
  return (
    <section className="kp-cc-col" aria-label={title}>
      <h4 className="kp-cc-title">{title} <span className="kp-muted">({rows.length})</span></h4>
      {rows.length === 0 ? <p className="kp-muted">{empty}</p> : (
        <ul className="kp-cc-list">{rows.map((r) => <Item key={r.id} row={r} share={total > 0 ? (r.inclusiveMs / total) * 100 : 0} onOpen={onOpen} />)}</ul>
      )}
    </section>
  );
}

/** Who calls the selected method and whom it calls, with the split between its own time and the time of its callees. */
export default function CallersView() {
  const sel = useCpuStore((s) => s.selected);
  const rev = useCpuStore((s) => s.historyRev);
  const { navigate, back, forward } = useCpuStore.getState();
  const data = useFetch((q) => (sel ? Promise.all([q.callers(sel.methodId, null, { limit: 100 }), q.callees(sel.methodId, null, { limit: 100 })]) : Promise.resolve(null)), [sel?.methodId]);

  useEffect(() => { if (sel && history.current?.methodId !== sel.methodId) navigate(sel); }, [sel, navigate]);
  const open = (r: CallTreeRow): void => navigate(toSelected(r.method, r.exclusiveMs, r.inclusiveMs));
  void rev;

  if (!sel) return <EmptyState icon="cpu" title={CPU.tabs.callers} text={CPU.callers.none} />;
  if (data.error) return <InlineAlert tone="bad" title={data.error.message} actions={<Button size="sm" onClick={data.reload}>{CPU.retry}</Button>}>{data.error.hint}</InlineAlert>;
  if (!data.data) return <Delayed><Skeleton rows={6} height={20} /></Delayed>;

  const [callers, callees] = data.data;
  const childMs = sum(callees.rows);
  const totalMs = Math.max(sum(callers.rows), sel.totalMs ?? 0, childMs);
  const selfMs = Math.max(0, totalMs - childMs);
  const selfPct = totalMs > 0 ? (selfMs / totalMs) * 100 : 0;
  const n = friendlyName(sel.method);

  return (
    <div className="kp-cc">
      <div className="kp-hs-tools">
        <Button size="sm" disabled={!history.canBack} onClick={back} aria-label={CPU.actions.back}>← {CPU.actions.back}</Button>
        <Button size="sm" disabled={!history.canForward} onClick={forward} aria-label={CPU.actions.forward}>{CPU.actions.forward} →</Button>
        <strong className="kp-cc-name" dir="auto"><span className="kp-muted">{n.namespace}</span>{n.name}</strong>
        <Button size="sm" variant="ghost" onClick={() => void goToSource(sel.method)}>{CPU.actions.goToSource}</Button>
      </div>
      <div className="kp-split" role="img" aria-label={`${CPU.callers.split}: ${CPU.callers.selfPart} ${formatPercent(selfPct)}, ${CPU.callers.childPart} ${formatPercent(100 - selfPct)}`}>
        <div className="kp-split-head"><strong>{CPU.callers.split}</strong><span className="kp-muted">{formatMs(totalMs)} · {CPU.timeLabel}</span></div>
        <div className="kp-split-bar"><i data-part="self" style={{ width: `${selfPct}%` }} /><i data-part="children" style={{ width: `${100 - selfPct}%` }} /></div>
        <div className="kp-split-legend"><span><i data-part="self" />{CPU.callers.selfPart}: {formatMs(selfMs)} ({formatPercent(selfPct)})</span><span><i data-part="children" />{CPU.callers.childPart}: {formatMs(childMs)} ({formatPercent(100 - selfPct)})</span></div>
      </div>
      <div className="kp-cc-cols">
        <Column title={CPU.callers.callers} rows={callers.rows} empty={CPU.callers.noCallers} onOpen={open} />
        <Column title={CPU.callers.callees} rows={callees.rows} empty={CPU.callers.noCallees} onOpen={open} />
      </div>
    </div>
  );
}
