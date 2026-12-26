import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { goToSource } from '../../cpu/sourceNav';
import type { AllocInfo, AllocSiteRow, AllocTypeRow, GcEvent, GcInfo, LargeAllocRow, LevelSeries } from '../../host/protocol';
import { formatBytes, gcChips, gcKindLabel, histogramBars, lastFragmentationPercent, spaced, stackSeries, TONE_WORD, type Tone } from '../../memory/memLogic';
import { nearestByTime } from '../../runtime/freezeLogic';
import { RuntimeProvider, useRuntimeCtx } from '../../runtime/RuntimeProvider';
import { useFocus } from '../../store/focusStore';
import { useTimeRange } from '../../store/uiStore';
import { GCS } from '../../strings.mem';
import { ArraySource, formatMs, formatPercent } from '../../ui/kit/chartMath';
import { colorOf, prepare, TimeChart, useCanvasBox, type ChartSeries } from '../../ui/kit/charts';
import { Badge, Delayed, EmptyState, ExplainPopover, InlineAlert, KpIcon, SectionCard, Segmented, Skeleton, Stat } from '../../ui/kit/kit';
import { useQuery } from '../../useQuery';
import { ErrorBlock, RowSkeleton } from '../memory/memParts';
import '../pages.css';

const LAYERS = ['gc.size.gen0', 'gc.size.gen1', 'gc.size.gen2', 'gc.size.loh', 'gc.size.poh'] as const;
const LAYER_NAMES = ['Gen 0', 'Gen 1', 'Gen 2', 'LOH', 'POH'] as const;
const LAYER_COLORS = ['--prof-alloc', '--prof-cpu', '--prof-gc', '--prof-exc', '--prof-lock'] as const;
const EVENT_LIMIT = 2000;

const toneKind = (t: Tone) => (t === 'ok' ? 'ok' : t === 'warn' ? 'warning' : 'critical') as 'ok' | 'warning' | 'critical';

/** Pause timeline: one bar per collection, height = pause. Canvas; redraws only when its data or size changes. */
function PauseBars({ events, domain }: { events: readonly GcEvent[]; domain: { from: number; to: number } }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const { w, h, dpr } = useCanvasBox(wrap, 84);
  const max = useMemo(() => events.reduce((a, e) => Math.max(a, e.pauseMs), 1), [events]);
  const span = Math.max(1, domain.to - domain.from);
  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 40) return;
    const ctx = prepare(c, w, h, dpr);
    if (!ctx) return;
    const plotW = w - 8;
    for (let i = 0; i < events.length; i++) {
      const e = events[i]!;
      const x = 4 + ((e.startMs - domain.from) / span) * plotW;
      if (x < 0 || x > w) continue;
      const bh = Math.max(2, (e.pauseMs / max) * (h - 14));
      ctx.fillStyle = colorOf(c, e.pauseMs > 100 ? '--prof-bad' : e.pauseMs > 50 ? '--prof-warn' : '--prof-gc');
      ctx.globalAlpha = hover === i ? 1 : 0.8;
      ctx.fillRect(x - 1, h - 12 - bh, 2.5, bh);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = colorOf(c, '--text-2');
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(formatMs(max), 4, 0);
  }, [events, w, h, dpr, domain.from, span, max, hover]);
  const onMove = (e: React.PointerEvent): void => {
    const r = canvas.current?.getBoundingClientRect();
    if (!r || events.length === 0) return;
    const t = domain.from + ((e.clientX - r.left - 4) / Math.max(1, w - 8)) * span;
    setHover(nearestByTime(events, t, (x) => x.startMs, () => 0));
  };
  const hv = hover !== null ? events[hover] : undefined;
  return (
    <div ref={wrap} className="kp-chart" role="group" aria-label={GCS.charts.pausesSummary} style={{ height: 84 }}>
      <canvas ref={canvas} style={{ width: w, height: h }} aria-hidden="true" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      <span className="kp-sr" role="status">{hv ? `GC #${hv.index}: ${formatMs(hv.pauseMs)} pause` : ''}</span>
      {hv && <span className="kp-readout">#{hv.index} · {gcKindLabel(hv)} · {formatMs(hv.pauseMs)} · {hv.reason}</span>}
    </div>
  );
}

function Histogram({ info }: { info: GcInfo }) {
  const bars = useMemo(() => histogramBars(info.pauseHistogram), [info.pauseHistogram]);
  return (
    <ul className="kp-hist" aria-label={GCS.charts.histogramSummary}>
      {bars.map((b) => (
        <li key={b.label} title={`${b.label}: ${b.count}`}>
          <span className="kp-hist-bar"><span style={{ height: `${Math.max(b.count > 0 ? 4 : 0, b.fraction * 100)}%` }} /></span>
          <span className="kp-hist-n">{b.count}</span>
          <span className="kp-hist-l">{b.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Gauge({ percent, tone }: { percent: number; tone: Tone }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="kp-gauge" data-tone={tone} role="img" aria-label={GCS.charts.gaugeSummary(formatPercent(percent))} style={{ ['--pct' as string]: `${Math.min(100, p * 5)}%` }}>
      <span className="kp-gauge-n">{formatPercent(percent)}</span>
    </div>
  );
}

const GcRow = memo(function GcRow({ e }: { e: GcEvent }) {
  const dash = GCS.table.dash;
  const induced = /induced|GC\.Collect/i.test(e.reason);
  return (
    <div className="kp-gcr" title={`${gcKindLabel(e)} · ${e.reason}`}>
      <span className="kp-num">{e.index}</span>
      <span>{GCS.table.genN(e.generation)}</span>
      <span className="kp-ellipsis" dir="auto">{e.reason}{induced && <> <Badge kind="warning">{GCS.table.induced}</Badge></>}</span>
      <span>{e.type}</span>
      <span className="kp-num">{formatMs(e.startMs)}</span>
      <span className="kp-num" data-tone={e.pauseMs > 100 ? 'bad' : e.pauseMs > 50 ? 'warn' : undefined}><strong>{formatMs(e.pauseMs)}</strong></span>
      <span className="kp-num">{e.heapBeforeBytes === null ? dash : formatBytes(e.heapBeforeBytes)}</span>
      <span className="kp-num">{e.heapAfterBytes === null ? dash : formatBytes(e.heapAfterBytes)}</span>
      <span className="kp-num">{e.promotedBytes === null ? dash : formatBytes(e.promotedBytes)}</span>
    </div>
  );
});

function Explainer() {
  return (
    <aside className="kp-gc-explain" aria-label={GCS.explain.title}>
      <h3 className="kp-card-title">{GCS.explain.title}</h3>
      {GCS.explain.items.map((it) => (
        <details key={it.q}><summary>{it.q}</summary><p>{it.a}</p></details>
      ))}
    </aside>
  );
}

export function GcShell() { return <GcTab />; }
export function AllocShell() { return <AllocTab />; }

function GcTab() {
  const { queries, session, rev } = useRuntimeCtx();
  const range = useTimeRange((s) => s.range);
  const [gen, setGen] = useState<number | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [slowest, setSlowest] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<VirtualListHandle>(null);
  const q = useQuery(queries, rev, (r) => r.gcEvents({ limit: EVENT_LIMIT, sortByPause: slowest }), [slowest]);
  const data = q.data;
  const info = data?.info;
  const events = useMemo(() => (data?.rows ?? []).slice().sort((a, b) => a.startMs - b.startMs), [data]);
  const shown = useMemo(() => {
    const base = slowest ? [...events].sort((a, b) => b.pauseMs - a.pauseMs) : events;
    const t = text.trim().toLowerCase();
    return base.filter((e) => (gen === null || e.generation === gen) && (!blocking || e.type === 'blocking') && (!t || e.reason.toLowerCase().includes(t)));
  }, [events, gen, blocking, slowest, text]);
  const series = (id: string): LevelSeries | undefined => data?.series?.find((s) => s.id === id);
  const layers = useMemo(() => LAYERS.map((id) => series(id)).filter((s): s is LevelSeries => !!s), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const stacked = useMemo(() => stackSeries(layers), [layers]);
  const counts = useMemo(() => {
    const cs = ['gc.count.gen0', 'gc.count.gen1', 'gc.count.gen2'].map((id) => series(id)).filter((s): s is LevelSeries => !!s);
    return cs.length ? new ArraySource(cs[0]!.t, cs.map((c) => c.v)) : null;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const loh = useMemo(() => {
    const cs = ['gc.size.loh', 'gc.size.poh'].map((id) => series(id)).filter((s): s is LevelSeries => !!s);
    return cs.length ? new ArraySource(cs[0]!.t, cs.map((c) => c.v)) : null;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const heapSeries = useMemo<ChartSeries[]>(() => layers.map((_, i) => ({ index: i, label: LAYER_NAMES[i]!, color: LAYER_COLORS[i]!, unit: 'bytes', fill: true })).reverse(), [layers]);
  const domain = useMemo(() => ({ from: 0, to: Math.max(1, session.durationMs) }), [session.durationMs]);
  const status = useMemo(() => (info ? gcChips(info, session.durationMs, lastFragmentationPercent(events)) : null), [info, session.durationMs, events]);

  // "Click on a GC marker of the master timeline": jump to the nearest collection.
  const nonce = useFocus((s) => s.nonce);
  useEffect(() => {
    const ev = useFocus.getState().event;
    if (!ev || ev.kind !== 'gc' || shown.length === 0) return;
    const i = nearestByTime(shown, ev.startMs, (e) => e.startMs, (e) => e.durationMs);
    if (i >= 0) { setActive(i); list.current?.scrollToIndex(i); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  const renderRow = useCallback((i: number) => { const e = shown[i]; return e ? <GcRow e={e} /> : <RowSkeleton />; }, [shown]);

  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!data) return <div className="kp-scroll"><Delayed><Skeleton rows={8} height={20} /></Delayed></div>;
  if (!info || info.count === 0) return <div className="kp-scroll"><EmptyState icon="gc" title={GCS.none} text={GCS.noneText} /></div>;
  const overall = status!.overall;
  return (
    <div className="kp-scroll kp-gc">
      {data.lostEvents > 0 && <InlineAlert tone="warn">{GCS.lost(spaced(data.lostEvents))}</InlineAlert>}
      {data.partial && <InlineAlert tone="warn">{GCS.partial}</InlineAlert>}
      {range && <p className="kp-sub">{GCS.table.range(spaced(shown.length))}</p>}
      <SectionCard title={<>{GCS.statusTitle} <Badge kind={toneKind(overall)}>{TONE_WORD[overall]}</Badge></>}>
        <p role="status">{overall === 'ok' ? GCS.healthy : overall === 'warn' ? GCS.watch : GCS.problem}</p>
        <ul className="kp-chips" aria-label={GCS.statusTitle}>
          {status!.chips.map((c) => (
            <li key={c.id} className="kp-statchip" data-tone={c.tone} title={c.hint}>
              <KpIcon name={c.tone === 'ok' ? 'check' : c.tone === 'warn' ? 'warn' : 'cross'} size={12} />
              <span><strong>{c.label}</strong> {c.value} · {TONE_WORD[c.tone]}</span>
            </li>
          ))}
        </ul>
        <p className="kp-muted">{GCS.thresholdsNote}</p>
      </SectionCard>
      <div className="kp-gc-grid">
        <div className="kp-gc-main">
          <SectionCard title={<>{GCS.charts.heap} <ExplainPopover text={GCS.explain.items[0]!.a} /></>}>
            {layers.length > 0 ? (
              <TimeChart source={stacked.stacked} series={heapSeries} version={0} height={170} domain={domain} brush={range} summary={GCS.charts.heapSummary}
                readout={(i) => layers.map((l, li) => `${LAYER_NAMES[li]}: ${l.v[i] === null || l.v[i] === undefined ? '—' : formatBytes(l.v[i] as number)}`)} />
            ) : <p className="kp-muted">{GCS.table.dash}</p>}
          </SectionCard>
          {counts && (
            <SectionCard title={GCS.charts.count}>
              <TimeChart source={counts} version={0} height={120} domain={domain} brush={range} summary={GCS.charts.countSummary}
                series={[{ index: 0, label: 'Gen 0', color: '--prof-alloc', unit: 'collections' }, { index: 1, label: 'Gen 1', color: '--prof-cpu', unit: 'collections' }, { index: 2, label: 'Gen 2', color: '--prof-gc', unit: 'collections' }].slice(0, counts.length ? 3 : 0)} />
            </SectionCard>
          )}
          <SectionCard title={GCS.charts.pauses}><PauseBars events={events} domain={domain} /></SectionCard>
          <div className="kp-gc-two">
            <SectionCard title={GCS.charts.histogram}><Histogram info={info} /></SectionCard>
            <SectionCard title={GCS.charts.gauge}>
              <Gauge percent={info.timeInGcPercent} tone={status!.chips[0]!.tone} />
              <dl className="kp-stats">
                <Stat label={GCS.stats.p50} value={formatMs(info.p50PauseMs)} hint={GCS.statTips.p50} />
                <Stat label={GCS.stats.p95} value={formatMs(info.p95PauseMs)} hint={GCS.statTips.p95} />
                <Stat label={GCS.stats.max} value={formatMs(info.maxPauseMs)} hint={GCS.statTips.max} />
                <Stat label={GCS.stats.total} value={formatMs(info.totalPauseMs)} hint={GCS.statTips.total} />
                <Stat label={GCS.stats.count} value={`${info.count} (Gen 0: ${info.gen0}, 1: ${info.gen1}, 2: ${info.gen2})`} />
              </dl>
            </SectionCard>
          </div>
          {loh && (
            <SectionCard title={<>{GCS.charts.loh} <ExplainPopover text={GCS.charts.lohText} /></>}>
              <TimeChart source={loh} version={0} height={110} domain={domain} brush={range} summary={GCS.charts.lohText}
                series={[{ index: 0, label: 'LOH', color: '--prof-exc', unit: 'bytes', fill: true }, { index: 1, label: 'POH', color: '--prof-lock', unit: 'bytes' }]} />
            </SectionCard>
          )}
          <SectionCard title={GCS.table.aria}
            actions={
              <span className="kp-tools">
                <label className="kp-check">{GCS.table.filterGen} <select className="input kp-select" value={gen ?? 'all'} onChange={(e) => setGen(e.target.value === 'all' ? null : Number(e.target.value))} aria-label={GCS.table.filterGen}>
                  <option value="all">{GCS.table.all}</option>{[0, 1, 2].map((g) => <option key={g} value={g}>{GCS.table.genN(g)}</option>)}</select></label>
                <label className="kp-check" data-tooltip={GCS.table.blockingTip}><input type="checkbox" checked={blocking} onChange={(e) => setBlocking(e.target.checked)} /> {GCS.table.blocking}</label>
                <label className="kp-check"><input type="checkbox" checked={slowest} onChange={(e) => setSlowest(e.target.checked)} /> {GCS.table.slowest}</label>
                <input className="input kp-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={GCS.table.search} aria-label={GCS.table.search} />
              </span>
            }>
            {shown.length === 0 ? <EmptyState icon="gc" title={GCS.table.empty} /> : (
              <div className="kp-table kp-gc-table">
                <div className="kp-gcr kp-ty-head" role="row">
                  <span className="kp-th" data-align="right">{GCS.table.index}</span><span className="kp-th">{GCS.table.gen}</span><span className="kp-th">{GCS.table.reason}</span><span className="kp-th">{GCS.table.type}</span><span className="kp-th" data-align="right">{GCS.table.time}</span>
                  <span className="kp-th" data-align="right" title={GCS.table.pauseTip}>{GCS.table.pause}</span><span className="kp-th" data-align="right">{GCS.table.before}</span><span className="kp-th" data-align="right">{GCS.table.after}</span><span className="kp-th" data-align="right" title={GCS.table.promotedTip}>{GCS.table.promoted}</span>
                </div>
                <VirtualList ref={list} count={shown.length} renderRow={renderRow} rowHeight={28} ariaLabel={GCS.table.aria} className="kp-vlist" activeIndex={Math.min(active, shown.length - 1)} onActiveIndexChange={setActive} />
              </div>
            )}
            {data.total > EVENT_LIMIT && <p className="kp-muted">{`Showing ${spaced(EVENT_LIMIT)} of ${spaced(data.total)} collections.`}</p>}
          </SectionCard>
        </div>
        <Explainer />
      </div>
    </div>
  );
}

const allocBytes = (r: { estimatedBytes: number }): string => `≈ ${formatBytes(r.estimatedBytes)}`;

function AllocTab() {
  const { queries, rev } = useRuntimeCtx();
  const types = useQuery(queries, rev, (r) => r.allocationTypes({ limit: 50 }), []);
  const sites = useQuery(queries, rev, (r) => r.allocationSites({ limit: 50 }), []);
  const large = useQuery(queries, rev, (r) => r.largeAllocations({ limit: 20 }), []);
  const A = GCS.alloc;
  const err = types.error ?? sites.error;
  if (err) return <div className="kp-scroll"><ErrorBlock error={err} reload={() => { types.reload(); sites.reload(); }} /></div>;
  if (!types.data) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={20} /></Delayed></div>;
  const info: AllocInfo | undefined = types.data.info;
  if (!info || info.source === 'none' || types.data.rows.length === 0) return <div className="kp-scroll"><EmptyState icon="memory" title={A.none} text={A.noneText} /></div>;
  return (
    <div className="kp-scroll">
      <p className="kp-sub"><Badge kind="estimated" title={A.estimateHelp}>{A.estimate}</Badge> {A.estimateHelp} {info.bytesPerSecond !== null && A.rate(formatBytes(info.bytesPerSecond))}</p>
      {info.capped && <InlineAlert tone="info">{A.capped}</InlineAlert>}
      <SectionCard title={A.types}>
        <table className="kp-simple-table"><caption className="kp-sr">{A.types}</caption>
          <thead><tr><th scope="col">{A.type}</th><th scope="col" className="kp-num">{A.bytes}</th><th scope="col" className="kp-num">{A.share}</th><th scope="col">{A.where}</th></tr></thead>
          <tbody>{types.data.rows.map((r: AllocTypeRow) => (
            <tr key={r.id}><td dir="auto"><strong>{r.typeName}</strong></td><td className="kp-num">{allocBytes(r)}</td><td className="kp-num">{formatPercent(r.percent)}</td>
              <td>{r.topMethod ? <button type="button" className="kp-link" onClick={() => void goToSource(r.topMethod!)} title={A.goto}>{r.topMethod.name}</button> : <span className="kp-muted">{A.noSource}</span>}</td></tr>
          ))}</tbody></table>
      </SectionCard>
      {sites.data && (
        <SectionCard title={A.sites}>
          <table className="kp-simple-table"><caption className="kp-sr">{A.sites}</caption>
            <thead><tr><th scope="col">{A.where}</th><th scope="col">{A.type}</th><th scope="col" className="kp-num">{A.bytes}</th><th scope="col" className="kp-num">{A.share}</th></tr></thead>
            <tbody>{sites.data.rows.map((r: AllocSiteRow) => (
              <tr key={r.id}><td>{r.method ? <button type="button" className="kp-link" onClick={() => void goToSource(r.method!)} title={A.goto}>{r.method.name}</button> : <span className="kp-muted">{A.noSource}</span>}</td>
                <td dir="auto">{r.topType}</td><td className="kp-num">{allocBytes(r)}</td><td className="kp-num">{formatPercent(r.percent)}</td></tr>
            ))}</tbody></table>
        </SectionCard>
      )}
      {large.data && large.data.rows.length > 0 && (
        <SectionCard title={A.large}>
          <table className="kp-simple-table"><caption className="kp-sr">{A.large}</caption>
            <thead><tr><th scope="col">{A.time}</th><th scope="col">{A.type}</th><th scope="col" className="kp-num">{A.size}</th><th scope="col">{A.where}</th></tr></thead>
            <tbody>{large.data.rows.map((r: LargeAllocRow) => (
              <tr key={r.id}><td className="kp-num">{formatMs(r.timeMs)}</td><td dir="auto">{r.typeName}</td><td className="kp-num">{formatBytes(r.objectBytes)}</td>
                <td>{r.method ? <button type="button" className="kp-link" onClick={() => void goToSource(r.method!)}>{r.method.name}</button> : <span className="kp-muted">{A.noSource}</span>}</td></tr>
            ))}</tbody></table>
        </SectionCard>
      )}
    </div>
  );
}

function Shell() {
  const [tab, setTab] = useState<'gc' | 'alloc'>('gc');
  return (
    <div className="kp-page">
      <div className="kp-cpu-head"><Segmented<'gc' | 'alloc'> label={GCS.title} value={tab} onChange={setTab} options={[{ value: 'gc', label: GCS.tabs.gc }, { value: 'alloc', label: GCS.tabs.alloc }]} /></div>
      {tab === 'gc' ? <GcTab /> : <AllocTab />}
    </div>
  );
}

/** The GC page: heap by generation, pauses, histogram, status chips, collections table and (estimated) allocations. */
export default function GcView() {
  return <RuntimeProvider icon="gc" title={GCS.noSession} text={GCS.noSessionText}><Shell /></RuntimeProvider>;
}
