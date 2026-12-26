import { memo, useCallback, useState } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import type { HeapInstanceRow } from '../../host/protocol';
import { useHeapCtx } from '../../memory/HeapProvider';
import { formatBytes, GEN_NAMES, spaced, splitType } from '../../memory/memLogic';
import { useMem, type TypeTarget } from '../../memory/memStore';
import { hideText, HIDDEN_TEXT, useShowStrings } from '../../memory/redact';
import { MEM } from '../../strings.mem';
import { useMode } from '../useMode';
import { EmptyState, InlineAlert, KpIcon, SectionCard } from '../../ui/kit/kit';
import { useQuery } from '../../useQuery';
import { ErrorBlock, RowSkeleton, usePagedRows } from './memParts';

const I = MEM.instances;

const InstanceRow = memo(function InstanceRow({ row, index, advanced, onWhy, selected }: { row: HeapInstanceRow; index: number; advanced: boolean; onWhy(address: string): void; selected: boolean }) {
  const show = useShowStrings();
  const preview = row.preview == null || show ? row.preview : hideText(row.preview);
  return (
    <div className="kp-inst" data-selected={selected || undefined}>
      <span className="kp-muted">{I.index(index + 1)}</span>
      <span className="kp-inst-prev" dir="auto" title={preview === HIDDEN_TEXT ? MEM.instances.hiddenHelp : preview ?? undefined}>{preview ?? '—'}{row.garbage && <span className="kp-muted"> · {I.garbage}</span>}</span>
      <span className="kp-num">{formatBytes(row.size)}</span>
      <span className="kp-muted">{GEN_NAMES[row.generation] ?? '—'}</span>
      {advanced && <code className="kp-code">{row.address}</code>}
      <Button size="sm" onClick={(e) => { e.stopPropagation(); onWhy(row.address); }}>{I.whyThis}</Button>
    </div>
  );
});

function ObjectCard({ snapshotId, address }: { snapshotId: string; address: string }) {
  const { heap, rev } = useHeapCtx();
  const show = useShowStrings();
  const q = useQuery(heap, rev, (h) => h.object(snapshotId, address), [snapshotId, address]);
  if (q.error) return <ErrorBlock error={q.error} reload={q.reload} />;
  const o = q.data;
  if (!o) return null;
  return (
    <SectionCard title={splitType(o.type).name}>
      <dl className="kp-kv"><dt>{MEM.path.address}</dt><dd><code className="kp-code">{o.address}</code></dd><dt>Size</dt><dd>{formatBytes(o.size)}</dd></dl>
      {o.fields.length > 0 && (
        <table className="kp-fields"><caption className="kp-sr">{I.fields}</caption><tbody>
          {o.fields.slice(0, 30).map((f) => <tr key={f.name}><th scope="row">{f.name}</th><td className="kp-muted">{splitType(f.type).name}</td><td dir="auto">{show ? f.value : hideText(f.value)}</td></tr>)}
        </tbody></table>
      )}
      {o.roots.length > 0 && <p className="kp-muted">{I.roots}: {o.roots.map((r) => r.description || r.kind).join(', ')}</p>}
    </SectionCard>
  );
}

/** Sample objects of one type in one snapshot. Identity is "type + short index"; addresses only in Details mode. */
export default function InstancesDrawer({ target }: { target: TypeTarget }) {
  const { heap, rev } = useHeapCtx();
  const set = useMem((s) => s.set);
  const advanced = useMode() === 'advanced';
  const [selected, setSelected] = useState<string | null>(null);
  const paged = usePagedRows<HeapInstanceRow>(
    async (offset, limit, signal) => { const r = await heap.instances(target.snapshotId, target.typeId, { offset, limit }, signal); return { total: r.total, rows: r.rows }; },
    [heap, rev, target.snapshotId, target.typeId], 50,
  );
  const onWhy = useCallback((address: string) => set({ why: { ...target, address }, instances: null }), [set, target]);
  const renderRow = useCallback((i: number) => {
    paged.ensure(i);
    const row = paged.get(i);
    return row ? <InstanceRow row={row} index={i} advanced={advanced} onWhy={onWhy} selected={selected === row.address} /> : <RowSkeleton />;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.version, paged.ensure, paged.get, advanced, onWhy, selected]);
  const name = splitType(target.type).name;
  return (
    <div className="kp-side-body">
      <div className="kp-side-head">
        <h3 className="kp-card-title">{I.title}: <span dir="auto">{name}</span></h3>
        <Button size="sm" variant="ghost" onClick={() => set({ instances: null })} aria-label={I.close}><KpIcon name="cross" size={13} /></Button>
      </div>
      <p className="kp-sub">{I.sample(spaced(Math.min(paged.total, 50 * 6)), spaced(paged.total))}</p>
      {paged.error ? <ErrorBlock error={paged.error} reload={paged.reload} /> : paged.total === 0 && !paged.loading ? <EmptyState icon="memory" title={I.empty} /> : (
        <div className="kp-table kp-grow">
          <VirtualList count={paged.total} renderRow={renderRow} rowHeight={30} ariaLabel={I.aria} className="kp-vlist" onActivate={(i) => { const r = paged.get(i); if (r) setSelected(r.address); }} onActiveIndexChange={(i) => { const r = paged.get(i); if (r) setSelected(r.address); }} />
        </div>
      )}
      {selected && <ObjectCard snapshotId={target.snapshotId} address={selected} />}
      <InlineAlert tone="info">{MEM.types.shallowHelp}</InlineAlert>
    </div>
  );
}
