import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import { isCancelled } from '../../cpu/asyncUtil';
import type { HeapDominatorResult, HeapDominatorRow } from '../../host/protocol';
import { useHeapCtx } from '../../memory/HeapProvider';
import { formatBytes, sliceBar, spaced, splitType, type Slice } from '../../memory/memLogic';
import { useMem } from '../../memory/memStore';
import { describeError, type FriendlyError } from '../../model/errors';
import { useRecording } from '../../store/recordingStore';
import { MEM } from '../../strings.mem';
import { colorOf, prepare, useCanvasBox } from '../../ui/kit/charts';
import { Delayed, EmptyState, ExplainPopover, InlineAlert, KpIcon, Skeleton } from '../../ui/kit/kit';
import { ErrorBlock } from './memParts';

const D = MEM.dom;
const PALETTE = ['--prof-cpu', '--prof-gc', '--prof-alloc', '--prof-exc', '--prof-lock', '--prof-ok', '--prof-warn', '--prof-bad', '--prof-idle'] as const;
const keyOf = (r: HeapDominatorRow): string => `${r.kind}:${r.kind === 'type' ? r.typeId : r.objectIndex}`;

/** One horizontal stacked bar: how much of the heap the biggest retainers keep alive. */
export function SliceBar({ slices }: { slices: readonly Slice[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h, dpr } = useCanvasBox(wrap, 28);
  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 20) return;
    const ctx = prepare(c, w, h, dpr);
    if (!ctx) return;
    let x = 0;
    slices.forEach((s, i) => {
      const width = Math.max(1, s.fraction * w);
      ctx.fillStyle = i === slices.length - 1 && s.label === 'Everything else' ? colorOf(c, '--border') : colorOf(c, PALETTE[i % PALETTE.length]!);
      ctx.fillRect(x, 0, Math.max(0, width - 1), h);
      x += width;
    });
  }, [slices, w, h, dpr]);
  const text = slices.map((s) => `${s.label} ${Math.round(s.fraction * 100)} %`).join(', ');
  return (
    <div ref={wrap} className="kp-slicebar" role="img" aria-label={`${D.topTitle}: ${text}`}>
      <canvas ref={canvas} style={{ width: w, height: h }} aria-hidden="true" />
      <ul className="kp-slicelegend">{slices.map((s, i) => <li key={`${s.label}${i}`}><i style={{ background: s.label === 'Everything else' ? 'var(--border)' : `var(${PALETTE[i % PALETTE.length]})` }} />{s.label} · {formatBytes(s.bytes)}</li>)}</ul>
    </div>
  );
}

interface Flat { row: HeapDominatorRow; depth: number; key: string; loading?: boolean }

const DomRow = memo(function DomRow({ f, open, onToggle, onWhy }: { f: Flat; open: boolean; onToggle(f: Flat): void; onWhy(r: HeapDominatorRow): void }) {
  const r = f.row;
  if (f.loading) return <div className="kp-dom" style={{ paddingInlineStart: 12 + f.depth * 16 }}><span className="kp-muted">{D.loadingChildren}</span></div>;
  const name = r.kind === 'type' ? splitType(r.type).name : r.label || splitType(r.type).name;
  return (
    <div className="kp-dom" style={{ paddingInlineStart: 4 + f.depth * 16 }} aria-expanded={r.hasChildren ? open : undefined}>
      <button type="button" className="kp-twisty" tabIndex={-1} disabled={!r.hasChildren} aria-label={open ? D.collapse : D.expand} onClick={(e) => { e.stopPropagation(); onToggle(f); }}>{r.hasChildren ? (open ? '▾' : '▸') : ''}</button>
      <span className="kp-ty-name"><strong dir="auto">{name}</strong>{r.kind === 'type' && <span className="kp-muted"> × {spaced(r.count)}</span>}</span>
      <span className="kp-num">{formatBytes(r.shallowBytes)}</span>
      <span className="kp-num"><strong>{formatBytes(r.retainedBytes)}</strong></span>
      <span className="kp-num">{r.percent < 0.1 ? '< 0.1' : r.percent.toFixed(1)} %</span>
      <Button size="sm" onClick={(e) => { e.stopPropagation(); onWhy(r); }}>{MEM.types.why}</Button>
    </div>
  );
});

/** Lazy dominator tree: top level = the biggest retainers; children load when a row opens. Never runs while recording. */
export default function DominatorsView() {
  const { leak } = useHeapCtx();
  const viewId = useMem((s) => s.viewId);
  const set = useMem((s) => s.set);
  const recState = useRecording((s) => s.m.state);
  const blocked = recState === 'recording' || recState === 'preparing' || recState === 'stopping';
  const [phase, setPhase] = useState<'idle' | 'computing' | 'ready'>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const [top, setTop] = useState<HeapDominatorResult | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [children, setChildren] = useState<Record<string, readonly HeapDominatorRow[] | 'loading'>>({});
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => { setPhase('idle'); setTop(null); setChildren({}); setError(null); setCancelled(false); return () => ctl.current?.abort(); }, [viewId, leak]);

  const compute = async (): Promise<void> => {
    if (!viewId || blocked) return;
    const c = new AbortController();
    ctl.current = c;
    setPhase('computing'); setError(null); setCancelled(false); setProgress(null);
    try {
      const r = await leak.dominators(viewId, { limit: 200 }, { signal: c.signal, onProgress: (p) => setProgress(p.percent) });
      if (c.signal.aborted) return;
      setTop(r); setPhase('ready');
    } catch (e) {
      if (isCancelled(e) || c.signal.aborted) { setCancelled(true); setPhase('idle'); } else { setError(describeError(e)); setPhase('idle'); }
    }
  };

  const toggle = useCallback(async (f: Flat): Promise<void> => {
    if (!viewId) return;
    const cur = children[f.key];
    if (cur && cur !== 'loading') { setChildren((m) => { const n = { ...m }; delete n[f.key]; return n; }); return; }
    if (cur === 'loading') return;
    setChildren((m) => ({ ...m, [f.key]: 'loading' }));
    try {
      const r = await leak.dominators(viewId, f.row.kind === 'type' ? { typeId: f.row.typeId, limit: 100 } : { parent: f.row.objectIndex ?? undefined, limit: 100 });
      setChildren((m) => ({ ...m, [f.key]: r.rows }));
    } catch (e) {
      setChildren((m) => { const n = { ...m }; delete n[f.key]; return n; });
      setError(describeError(e));
    }
  }, [leak, viewId, children]);

  const flat = useMemo<Flat[]>(() => {
    const out: Flat[] = [];
    const walk = (rows: readonly HeapDominatorRow[], depth: number): void => {
      for (const row of rows) {
        const key = keyOf(row);
        const f: Flat = { row, depth, key };
        out.push(f);
        const kids = children[key];
        if (kids === 'loading') out.push({ row, depth: depth + 1, key: `${key}/loading`, loading: true });
        else if (kids) walk(kids, depth + 1);
      }
    };
    if (top) walk(top.rows, 0);
    return out;
  }, [top, children]);

  const onWhy = useCallback((r: HeapDominatorRow) => { if (viewId) set({ why: { snapshotId: viewId, typeId: r.typeId, type: r.type, address: r.kind === 'object' ? r.address ?? undefined : undefined }, instances: null }); }, [viewId, set]);
  const renderRow = useCallback((i: number) => { const f = flat[i]; return f ? <DomRow f={f} open={!!children[f.key] && children[f.key] !== 'loading'} onToggle={(x) => void toggle(x)} onWhy={onWhy} /> : null; }, [flat, children, toggle, onWhy]);
  const slices = useMemo(() => (top ? sliceBar(top.rows.filter((r) => r.kind === 'type' || r.kind === 'object'), top.reachableBytes) : []), [top]);

  if (!viewId) return <EmptyState icon="memory" title={D.noSnapshot} text={D.noSnapshotText} />;
  return (
    <div className="kp-mem-pane">
      <p className="kp-sub">{D.what} <ExplainPopover text={D.why} /></p>
      {error && <ErrorBlock error={error} />}
      {phase === 'idle' && (
        <div className="kp-card kp-compute">
          <p>{D.computeText}</p>
          {cancelled && <p className="kp-muted" role="status">{D.cancelled}</p>}
          {blocked && <InlineAlert tone="info">{D.blocked}</InlineAlert>}
          <Button variant="primary" onClick={() => void compute()} disabled={blocked}>{D.compute}</Button>
        </div>
      )}
      {phase === 'computing' && (
        <div className="kp-card kp-compute" role="status" aria-live="polite">
          <p>{D.computing} {progress !== null ? `${Math.round(progress)} %` : ''}</p>
          <div className="kp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined}><span style={{ width: `${progress ?? 5}%` }} /></div>
          <Button size="sm" onClick={() => ctl.current?.abort()}><KpIcon name="stop" size={12} /> {D.cancel}</Button>
        </div>
      )}
      {phase === 'ready' && top && (
        <>
          {top.partial && <InlineAlert tone="warn">{D.partial(top.partialReason)}</InlineAlert>}
          <h4 className="kp-card-title">{D.topTitle}</h4>
          <SliceBar slices={slices} />
          {flat.length === 0 ? <EmptyState icon="memory" title={D.empty} /> : (
            <div className="kp-table">
              <div className="kp-dom kp-ty-head" role="row"><span /><span className="kp-th">{D.obj}</span><span className="kp-th" data-align="right" title={MEM.types.sizeTip}>{D.shallow}</span><span className="kp-th" data-align="right" title={D.retainedTip}>{D.retained}</span><span className="kp-th" data-align="right">{D.share}</span><span /></div>
              <VirtualList count={flat.length} renderRow={renderRow} rowHeight={30} ariaLabel={D.aria} className="kp-vlist" onActivate={(i) => { const f = flat[i]; if (f && !f.loading && f.row.hasChildren) void toggle(f); }} />
            </div>
          )}
        </>
      )}
      {phase === 'computing' && <Delayed><Skeleton rows={3} height={18} /></Delayed>}
    </div>
  );
}
