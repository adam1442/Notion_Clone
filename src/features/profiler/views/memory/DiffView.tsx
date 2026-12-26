import { memo, useCallback, useMemo } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import type { HeapDiffRow } from '../../host/protocol';
import { useHeapCtx } from '../../memory/HeapProvider';
import { diffRowModel, topDiffHeadline } from '../../memory/memLogic';
import { useMem } from '../../memory/memStore';
import { MEM } from '../../strings.mem';
import { Delayed, EmptyState, InlineAlert, Skeleton } from '../../ui/kit/kit';
import { Chip, ErrorBlock, RowSkeleton, usePagedRows } from './memParts';

const D = MEM.diff;

const DiffRow = memo(function DiffRow({ row, b }: { row: HeapDiffRow; b: string }) {
  const m = diffRowModel(row);
  const set = useMem((s) => s.set);
  const arrow = m.tone === 'up' ? '▲' : m.tone === 'down' ? '▼' : '•';
  return (
    <div className="kp-df" title={m.headline}>
      <span className="kp-ty-name"><strong dir="auto">{m.name}</strong>{m.namespace && <span className="kp-muted" dir="auto"> {m.namespace}</span>}</span>
      <span className="kp-num">{m.countA}</span>
      <span className="kp-num">{m.countB}</span>
      <Chip tone={m.tone} title={D.dCountTip}>{arrow} {m.deltaCount}</Chip>
      <Chip tone={m.tone} title={D.dBytesTip}>{m.deltaBytes}</Chip>
      <Button size="sm" onClick={(e) => { e.stopPropagation(); set({ why: { snapshotId: b, typeId: -1, type: row.type }, instances: null }); }} data-tooltip={MEM.types.whyTip}>{MEM.types.why}</Button>
    </div>
  );
});

/** Types whose number of objects changed from snapshot A (older) to B. Rows are per type: objects cannot be matched one by one. */
export default function DiffView() {
  const { heap, filter, rev } = useHeapCtx();
  const a = useMem((s) => s.a);
  const b = useMem((s) => s.b);
  const snapshots = useMem((s) => s.snapshots);
  const filterKey = JSON.stringify(filter);
  const ready = !!a && !!b && a !== b;
  const paged = usePagedRows<HeapDiffRow, { partial: boolean; rows: readonly HeapDiffRow[] }>(
    async (offset, limit, signal) => {
      if (!a || !b || a === b) return null;
      const r = await heap.diff(a, b, { ...filter, offset, limit, sort: 'deltaBytes' }, signal);
      return { total: r.total, rows: r.rows, extra: { partial: r.partial, rows: r.rows } };
    },
    [heap, a, b, rev, filterKey],
  );
  const headline = useMemo(() => (paged.extra ? topDiffHeadline(paged.extra.rows) : null), [paged.extra]);
  const renderRow = useCallback((i: number) => {
    paged.ensure(i);
    const row = paged.get(i);
    return row && b ? <DiffRow row={row} b={b} /> : <RowSkeleton />;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.version, paged.ensure, paged.get, b]);

  if (snapshots.length < 2 || !a || !b) return <EmptyState icon="memory" title={D.needTwo} text={D.needTwoText} />;
  if (!ready) return <InlineAlert tone="info">{D.same}</InlineAlert>;
  return (
    <div className="kp-mem-pane">
      {paged.extra?.partial && <InlineAlert tone="warn">{MEM.quality.partial}</InlineAlert>}
      {!paged.loading && (
        <p className="kp-headline" role="status" data-tone={headline ? 'warn' : 'ok'}><strong>{D.headline}:</strong> {headline ?? D.none}</p>
      )}
      <p className="kp-sub">{D.caution}</p>
      {paged.error ? <ErrorBlock error={paged.error} reload={paged.reload} /> : paged.loading && paged.total === 0 ? <Delayed><Skeleton rows={8} height={22} /></Delayed> : paged.total === 0 ? <EmptyState icon="memory" title={D.none} /> : (
        <div className="kp-table">
          <div className="kp-df kp-ty-head" role="row">
            <span className="kp-th">{D.type}</span><span className="kp-th" data-align="right">{D.before}</span><span className="kp-th" data-align="right">{D.after}</span>
            <span className="kp-th" title={D.dCountTip}>{D.dCount}</span><span className="kp-th" title={D.dBytesTip}>{D.dBytes}</span><span />
          </div>
          <VirtualList count={paged.total} renderRow={renderRow} rowHeight={30} ariaLabel={D.aria} className="kp-vlist" />
        </div>
      )}
    </div>
  );
}
