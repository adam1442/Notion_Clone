import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import { copyText, goToSource } from '../../cpu/sourceNav';
import type { FreezeRow } from '../../host/protocol';
import { spaced } from '../../memory/memLogic';
import { FIX, nearestByTime, overlappingGc, sortFreezes, stackFrames } from '../../runtime/freezeLogic';
import { RuntimeProvider, useRuntimeCtx } from '../../runtime/RuntimeProvider';
import { useFocus } from '../../store/focusStore';
import { useProfilerUi } from '../../store/uiStore';
import { FRZ } from '../../strings.mem';
import { formatMs } from '../../ui/kit/chartMath';
import { colorOf, prepare, useCanvasBox } from '../../ui/kit/charts';
import { Badge, Delayed, EmptyState, InlineAlert, SectionCard, Skeleton } from '../../ui/kit/kit';
import { useQuery } from '../../useQuery';
import { ErrorBlock, RowSkeleton } from '../memory/memParts';
import '../pages.css';

const SEV_COLOR = { janky: '--prof-warn', freeze: '--prof-exc', hang: '--prof-bad' } as const;
const SEV_BADGE = { janky: 'info', freeze: 'warning', hang: 'critical' } as const;

/** All freezes on a time axis: a span per freeze, colour (and the list below) tells janky / freeze / hang. */
function FreezeStrip({ rows, durationMs, selected, onPick }: { rows: readonly FreezeRow[]; durationMs: number; selected: number | null; onPick(id: number): void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h, dpr } = useCanvasBox(wrap, 44);
  const total = Math.max(1, durationMs);
  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 40) return;
    const ctx = prepare(c, w, h, dpr);
    if (!ctx) return;
    ctx.fillStyle = colorOf(c, '--border-subtle');
    ctx.fillRect(0, h - 10, w, 2);
    for (const f of rows) {
      const x = (f.startMs / total) * w;
      const width = Math.max(3, (f.durationMs / total) * w);
      ctx.fillStyle = colorOf(c, SEV_COLOR[f.severity]);
      ctx.fillRect(x, 4, width, h - 16);
      if (f.id === selected) { ctx.strokeStyle = colorOf(c, '--text'); ctx.lineWidth = 2; ctx.strokeRect(x - 1, 3, width + 2, h - 14); }
    }
  }, [rows, w, h, dpr, total, selected]);
  const click = (e: React.PointerEvent): void => {
    const r = canvas.current?.getBoundingClientRect();
    if (!r || rows.length === 0) return;
    const t = ((e.clientX - r.left) / Math.max(1, w)) * total;
    const i = nearestByTime(rows, t, (f) => f.startMs, (f) => f.durationMs);
    if (i >= 0) onPick(rows[i]!.id);
  };
  return (
    <div ref={wrap} className="kp-chart" role="group" aria-label={FRZ.timelineSummary(String(rows.length))} style={{ height: 44 }}>
      <canvas ref={canvas} style={{ width: w, height: h, cursor: 'pointer' }} aria-hidden="true" onPointerDown={click} />
    </div>
  );
}

const FreezeItem = memo(function FreezeItem({ f }: { f: FreezeRow }) {
  return (
    <div className="kp-frz" title={FRZ.severityTip[f.severity]}>
      <Badge kind={SEV_BADGE[f.severity]}>{FRZ.severity[f.severity]}</Badge>
      <span className="kp-num"><strong>{formatMs(f.durationMs)}</strong></span>
      <span className="kp-num">{formatMs(f.startMs)}</span>
      <span className="kp-ellipsis">{FRZ.kinds[f.kind]}</span>
      <span className="kp-ellipsis" dir="auto">{f.culprit ? f.culprit.name : '—'}</span>
    </div>
  );
});

function Details({ f, gcMarkers, onShowGc }: { f: FreezeRow; gcMarkers: readonly { startMs: number; durationMs: number; kind: 'gc'; count: number; label: string }[]; onShowGc(): void }) {
  const [framework, setFramework] = useState(false);
  const fix = FIX[f.kind];
  const frames = stackFrames(f.stack, framework);
  const gc = gcMarkers[0];
  const src = f.culprit ? { ...f.culprit, file: f.file ?? f.culprit.file, line: f.line ?? f.culprit.line } : null;
  return (
    <SectionCard title={<>{FRZ.details} <Badge kind="suspected" title={FRZ.suspectedHelp}>{FRZ.suspected}</Badge></>} className="kp-frz-details">
      <p role="status"><strong>{FRZ.kinds[f.kind]}</strong> · {FRZ.confidence[f.confidence]} confidence · {formatMs(f.durationMs)} · {FRZ.resolution(String(Math.round(f.resolutionMs)))} · {FRZ.samples(spaced(f.samples))}</p>
      {f.ongoing && <InlineAlert tone="warn">{FRZ.ongoing}</InlineAlert>}
      {f.confidence === 'low' && <InlineAlert tone="info">{FRZ.lowConfidence}</InlineAlert>}
      {(gc || f.gcPauseMs > 0) && <InlineAlert tone="info" actions={<Button size="sm" onClick={onShowGc}>{FRZ.gcOpen}</Button>}>{FRZ.gcOverlap(String(Math.round(f.gcPauseMs || gc?.durationMs || 0)))}</InlineAlert>}
      {f.lockWaitMs > 0 && <p className="kp-muted">{FRZ.lockOverlap(String(Math.round(f.lockWaitMs)))}</p>}
      <h4>{FRZ.culprit}</h4>
      <p>{f.culprit ? <><code className="kp-code" dir="auto">{f.culprit.typeName ? `${f.culprit.typeName}.` : ''}{f.culprit.name}</code>{f.file && <span className="kp-muted"> {f.file.replace(/^.*[\\/]/, '')}{f.line ? `:${f.line}` : ''}</span>}</> : <span className="kp-muted">—</span>}
        {' '}{src && <Button size="sm" variant="primary" onClick={() => void goToSource(src)} disabled={!src.file}>{src.file ? FRZ.goto : FRZ.gotoNone}</Button>}</p>
      {f.leaf && <p className="kp-muted">{FRZ.leaf}: <code className="kp-code" dir="auto">{f.leaf.name}</code></p>}
      {f.stack.length > 0 && (
        <details open>
          <summary>{FRZ.stack}</summary>
          <label className="kp-check"><input type="checkbox" checked={framework} onChange={(e) => setFramework(e.target.checked)} /> {FRZ.showFramework}</label>
          <ol className="kp-stack">{frames.slice(0, 40).map((m, i) => <li key={`${m.methodId}-${i}`} data-user={m.isUserCode || undefined}><code dir="auto">{m.typeName ? `${m.typeName}.` : ''}{m.name}</code></li>)}</ol>
          <Button size="sm" variant="ghost" onClick={() => void copyText(f.stack.map((m) => `${m.typeName ? `${m.typeName}.` : ''}${m.name}`).join('\n'))}>Copy stack</Button>
        </details>
      )}
      <h4>{FRZ.howTitle}: {fix.title}</h4>
      <p>{fix.text}</p>
      <div className="kp-before-after">
        <div><h5>{FRZ.before}</h5><pre className="kp-pre"><code>{fix.before}</code></pre></div>
        <div><h5>{FRZ.after}</h5><pre className="kp-pre"><code>{fix.after}</code></pre></div>
      </div>
    </SectionCard>
  );
}

export function FreezesShell() { return <Shell />; }

function Shell() {
  const { queries, session, rev } = useRuntimeCtx();
  const setView = useProfilerUi((s) => s.setView);
  const q = useQuery(queries, rev, (r) => r.uiFreezes({ limit: 200 }), []);
  const markers = useQuery(queries, rev, (r) => r.markers({ limit: 500 }), []);
  const [sel, setSel] = useState<number | null>(null);
  const rows = useMemo(() => sortFreezes(q.data?.rows ?? []), [q.data]);
  const time = useMemo(() => [...rows].sort((a, b) => a.startMs - b.startMs), [rows]);
  const nonce = useFocus((s) => s.nonce);
  useEffect(() => {
    const ev = useFocus.getState().event;
    if (ev?.kind !== 'freeze' || time.length === 0) return;
    const i = nearestByTime(time, ev.startMs, (f) => f.startMs, (f) => f.durationMs);
    if (i >= 0) setSel(time[i]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, time]);
  const active = rows.findIndex((r) => r.id === sel);
  const current = rows[active >= 0 ? active : 0];
  const gc = useMemo(() => (current ? overlappingGc(current, markers.data?.rows ?? []) : []), [current, markers.data]) as { startMs: number; durationMs: number; kind: 'gc'; count: number; label: string }[];
  const renderRow = useCallback((i: number) => { const f = rows[i]; return f ? <FreezeItem f={f} /> : <RowSkeleton />; }, [rows]);

  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={20} /></Delayed></div>;
  const info = q.data.info;
  if (rows.length === 0) {
    return (
      <div className="kp-scroll">
        {q.data.lostEvents > 0 && <InlineAlert tone="warn">{`${spaced(q.data.lostEvents)} events were lost while recording.`}</InlineAlert>}
        {info && info.threads.length === 0 ? <EmptyState icon="freezes" title={FRZ.noThreads} text={FRZ.noThreadsText} /> : <EmptyState icon="check" title={FRZ.healthy} text={FRZ.healthyText} />}
        {info && info.startupBusyMs > 0 && <p className="kp-muted">{FRZ.startupBusy(String(Math.round(info.startupBusyMs)))}</p>}
      </div>
    );
  }
  return (
    <div className="kp-scroll kp-frz-page">
      {q.data.lostEvents > 0 && <InlineAlert tone="warn">{`${spaced(q.data.lostEvents)} events were lost while recording.`}</InlineAlert>}
      <p className="kp-sub"><Badge kind="suspected" title={FRZ.suspectedHelp}>{FRZ.suspected}</Badge> {info ? FRZ.count(info.janky, info.freeze, info.hang) : ''}. {FRZ.limit}</p>
      <SectionCard title={FRZ.timelineAria}><FreezeStrip rows={time} durationMs={session.durationMs} selected={current?.id ?? null} onPick={setSel} />
        <ul className="kp-legend-inline" aria-hidden="true">{(['janky', 'freeze', 'hang'] as const).map((s) => <li key={s}><i style={{ background: `var(${SEV_COLOR[s]})` }} />{FRZ.severity[s]} · {FRZ.severityTip[s]}</li>)}</ul>
      </SectionCard>
      <SectionCard title={FRZ.list}>
        <div className="kp-table kp-fixed-h">
          <div className="kp-frz kp-ty-head" role="row"><span className="kp-th">{FRZ.severity.freeze}</span><span className="kp-th" data-align="right">{FRZ.dur}</span><span className="kp-th" data-align="right">{FRZ.at}</span><span className="kp-th">{FRZ.kind}</span><span className="kp-th">{FRZ.where}</span></div>
          <VirtualList count={rows.length} renderRow={renderRow} rowHeight={30} ariaLabel={FRZ.listAria} className="kp-vlist" activeIndex={Math.max(0, active)} onActiveIndexChange={(i) => setSel(rows[i]?.id ?? null)} />
        </div>
      </SectionCard>
      {current ? <Details f={current} gcMarkers={gc} onShowGc={() => { useFocus.getState().focus({ kind: 'gc', startMs: gc[0]?.startMs ?? current.startMs, durationMs: gc[0]?.durationMs ?? 0, label: 'GC pause' }); setView('gc'); }} /> : <EmptyState icon="freezes" title={FRZ.empty} text={FRZ.pickText} />}
    </div>
  );
}

/** The UI Freezes page (WPF focus): a timeline of freezes, the list, the cause and how to fix it. Everything here is Suspected. */
export default function FreezesView() {
  return <RuntimeProvider icon="freezes" title={FRZ.noSession} text={FRZ.noSessionText}><Shell /></RuntimeProvider>;
}
