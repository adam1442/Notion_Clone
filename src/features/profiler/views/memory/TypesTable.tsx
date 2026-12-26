import { memo, useCallback, useMemo } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import { useDebounced } from '../../cpu/useCpu';
import type { HeapSummaryResult, HeapTypeRow } from '../../host/protocol';
import { useHeapCtx } from '../../memory/HeapProvider';
import { formatBytes, QUICK_AVAILABLE, spaced, typeRowModel, type QuickFilter } from '../../memory/memLogic';
import { useMem, type TypeSort } from '../../memory/memStore';
import { MEM } from '../../strings.mem';
import { Badge, Delayed, EmptyState, ExplainPopover, InlineAlert, SectionCard, Skeleton } from '../../ui/kit/kit';
import { useQuery } from '../../useQuery';
import { ErrorBlock, GenBar, GenLegend, RowSkeleton, usePagedRows } from './memParts';

const T = MEM.types;

const TypeRow = memo(function TypeRow({ row, snapshotId }: { row: HeapTypeRow; snapshotId: string }) {
  const m = typeRowModel(row);
  const set = useMem((s) => s.set);
  const target = { snapshotId, typeId: row.typeId, type: row.type };
  return (
    <div className="kp-ty" title={m.full}>
      <span className="kp-ty-name"><strong dir="auto">{m.name}</strong>{m.namespace && <span className="kp-muted" dir="auto"> {m.namespace}</span>}{m.isUser && <> <Badge kind="info">My code</Badge></>}</span>
      <span className="kp-num">{m.count}</span>
      <span className="kp-num">{m.bytes}</span>
      <span className="kp-num">{m.percent}</span>
      <GenBar mix={m.mix} text={m.mixText} />
      <span className="kp-ty-actions">
        <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); set({ instances: target, why: null }); }} data-tooltip={T.instancesTip}>{T.instances}</Button>
        <Button size="sm" onClick={(e) => { e.stopPropagation(); set({ why: target, instances: null }); }} data-tooltip={T.whyTip}>{T.why}</Button>
      </span>
    </div>
  );
});

function SortHead({ label, tip, k, align }: { label: string; tip: string; k: TypeSort; align?: 'right' }) {
  const sort = useMem((s) => s.sort);
  const set = useMem((s) => s.set);
  return <button type="button" className="kp-th" data-align={align} aria-sort={sort === k ? (k === 'name' ? 'ascending' : 'descending') : 'none'} title={tip} onClick={() => set({ sort: k })}>{label}{sort === k ? (k === 'name' ? ' ▲' : ' ▼') : ''}</button>;
}

function Filters() {
  const s = useMem();
  const quick = (q: QuickFilter): void => {
    if (!QUICK_AVAILABLE[q]) return;
    if (q === 'grew') s.set({ tab: 'diff', quick: q });
    else s.set({ quick: q, sort: q === 'largest' ? 'bytes' : s.sort });
  };
  const hasTwo = s.snapshots.length >= 2;
  return (
    <div className="kp-tools" role="group" aria-label="Filters">
      <input className="input kp-search" type="search" value={s.search} onChange={(e) => s.set({ search: e.target.value })} placeholder={T.searchPh} aria-label={T.search} />
      <label className="kp-check" data-tooltip={T.myCodeTip}><input type="checkbox" checked={s.myCode} onChange={(e) => s.set({ myCode: e.target.checked })} /> {T.myCode}</label>
      <input className="input kp-ns" value={s.namespace} onChange={(e) => s.set({ namespace: e.target.value })} placeholder={T.namespacePh} aria-label={T.namespace} />
      <label className="kp-check">{T.minCount} <input className="input kp-min" type="number" min={0} value={s.minCount || ''} placeholder="0" onChange={(e) => s.set({ minCount: Math.max(0, Number(e.target.value) || 0) })} aria-label={`${T.minCount} ${T.minCountSuffix}`} /> {T.minCountSuffix}</label>
      <span className="kp-quick" role="group" aria-label="Quick filters">
        {(['grew', 'largest', 'finalizer'] as const).map((q) => (
          <button key={q} type="button" className="kp-pill" aria-pressed={s.quick === q} disabled={!QUICK_AVAILABLE[q] || (q === 'grew' && !hasTwo)} title={T.quickTips[q]} onClick={() => quick(q)}>{T.quick[q]}</button>
        ))}
      </span>
    </div>
  );
}

function Duplicates({ summary }: { summary: HeapSummaryResult }) {
  const d = summary.strings;
  return (
    <SectionCard title={<>{T.stringsTitle} <ExplainPopover text={T.stringsHelp} /></>}>
      {d.duplicates.length === 0 ? <p className="kp-muted">{T.stringsNone}</p> : (
        <ul className="kp-list kp-dups">
          {d.duplicates.slice(0, 5).map((x) => (
            <li key={x.text}><code className="kp-code" dir="auto">{x.text.length > 60 ? `${x.text.slice(0, 60)}…` : x.text || '(empty)'}</code><span className="kp-muted">{T.stringsWasted(spaced(x.count), formatBytes(x.wastedBytes))}</span></li>
          ))}
        </ul>
      )}
      {d.truncated && <p className="kp-muted">{T.stringsTruncated}</p>}
    </SectionCard>
  );
}

export default function TypesTable() {
  const { heap, filter, rev } = useHeapCtx();
  const viewId = useMem((s) => s.viewId);
  const sort = useMem((s) => s.sort);
  const search = useDebounced(useMem((s) => s.search), 250);
  const hasSnapshots = useMem((s) => s.snapshots.length > 0);
  const filterKey = JSON.stringify(filter);
  const paged = usePagedRows<HeapTypeRow, { totalCount: number; totalBytes: number; partial: boolean }>(
    async (offset, limit, signal) => {
      if (!viewId) return null;
      const r = await heap.types(viewId, { ...filter, offset, limit, sort, filter: search || null }, signal);
      return { total: r.total, rows: r.rows, extra: { totalCount: r.totalCount, totalBytes: r.totalBytes, partial: r.partial } };
    },
    [heap, viewId, rev, filterKey, sort, search],
  );
  const summary = useQuery(heap, rev, (h) => (viewId ? h.summary(viewId, filter) : Promise.reject(new Error('none'))), [viewId, filterKey], !!viewId);
  const renderRow = useCallback((i: number) => {
    paged.ensure(i);
    const row = paged.get(i);
    return row && viewId ? <TypeRow row={row} snapshotId={viewId} /> : <RowSkeleton />;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.version, paged.ensure, paged.get, viewId]);
  const header = useMemo(() => (
    <div className="kp-ty kp-ty-head" role="row">
      <SortHead label={T.type} tip={T.type} k="name" />
      <SortHead label={T.count} tip={T.countTip} k="count" align="right" />
      <SortHead label={T.size} tip={T.sizeTip} k="bytes" align="right" />
      <span className="kp-th" data-align="right" title={T.shareTip}>{T.share}</span>
      <span className="kp-th" title={T.gensTip}>{T.gens} <GenLegend /></span>
      <span />
    </div>
  ), []);

  if (!hasSnapshots || !viewId) return <EmptyState icon="memory" title={T.noSnapshot} text={T.noSnapshotText} />;
  const extra = paged.extra;
  return (
    <div className="kp-mem-pane">
      <Filters />
      {extra?.partial && <InlineAlert tone="warn">{MEM.quality.partial}</InlineAlert>}
      {extra && <p className="kp-sub" role="status">{T.totals(spaced(extra.totalCount), formatBytes(extra.totalBytes))} · {T.shallowHelp}</p>}
      {summary.data && <Duplicates summary={summary.data} />}
      {paged.error ? <ErrorBlock error={paged.error} reload={paged.reload} /> : paged.loading && paged.total === 0 ? <Delayed><Skeleton rows={8} height={22} /></Delayed> : paged.total === 0 ? <EmptyState icon="memory" title={T.empty} text={T.emptyText} /> : (
        <div className="kp-table">
          {header}
          <VirtualList count={paged.total} renderRow={renderRow} rowHeight={30} ariaLabel={T.aria} className="kp-vlist" />
        </div>
      )}
    </div>
  );
}
