import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { VirtualList } from '@/ui/VirtualList';
import { goToSource } from '../../cpu/sourceNav';
import type { ExceptionGroupRow, JitRow, MarkerRow, ThreadListRow } from '../../host/protocol';
import { spaced } from '../../memory/memLogic';
import { MARKER_NAME } from '../../timeline/timelineMath';
import { nearestByTime } from '../../runtime/freezeLogic';
import { RuntimeProvider, useRuntimeCtx } from '../../runtime/RuntimeProvider';
import { useFocus } from '../../store/focusStore';
import { EVT } from '../../strings.mem';
import { ArraySource, formatMs } from '../../ui/kit/chartMath';
import { TimeChart } from '../../ui/kit/charts';
import { Badge, Delayed, EmptyState, ExplainPopover, InlineAlert, SectionCard, Segmented, Skeleton, Stat } from '../../ui/kit/kit';
import { useQuery } from '../../useQuery';
import { ErrorBlock, RowSkeleton } from '../memory/memParts';
import '../pages.css';

type Tab = keyof typeof EVT.tabs;
const TABS: readonly Tab[] = ['exceptions', 'locks', 'pool', 'startup', 'log'];

const Loading = () => <div className="kp-scroll"><Delayed><Skeleton rows={6} height={20} /></Delayed></div>;
const where = (m: { name: string; typeName: string } | null, file: string | null, line: number | null): string => (m ? `${m.typeName ? `${m.typeName}.` : ''}${m.name}${file ? ` (${file.replace(/^.*[\\/]/, '')}${line ? `:${line}` : ''})` : ''}` : '—');

// ---------------- Exceptions ----------------
const ExcRow = memo(function ExcRow({ g }: { g: ExceptionGroupRow }) {
  return (
    <div className="kp-exr" title={g.message}>
      <span className="kp-ellipsis" dir="auto"><strong>{g.typeName}</strong></span>
      <span className="kp-num">{spaced(g.count)}</span>
      <span className="kp-num">{formatMs(g.lastMs)}</span>
      <span className="kp-ellipsis" dir="auto">{where(g.topMethod, g.file, g.line)}</span>
    </div>
  );
});

function Exceptions() {
  const { queries, rev } = useRuntimeCtx();
  const q = useQuery(queries, rev, (r) => r.exceptionGroups({ limit: 300 }), []);
  const [mine, setMine] = useState(false);
  const [active, setActive] = useState(0);
  const rows = useMemo(() => (q.data?.rows ?? []).filter((g) => !mine || g.topMethod?.isUserCode), [q.data, mine]);
  const nonce = useFocus((s) => s.nonce);
  useEffect(() => {
    const ev = useFocus.getState().event;
    if (ev?.kind !== 'exception' || rows.length === 0) return;
    const i = nearestByTime(rows, ev.startMs, (g) => g.firstMs, (g) => Math.max(0, g.lastMs - g.firstMs));
    if (i >= 0) setActive(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
  const series = q.data?.series?.find((s) => s.id === 'exceptions');
  const source = useMemo(() => (series ? new ArraySource(series.t, [series.v]) : null), [series]);
  const renderRow = useCallback((i: number) => { const g = rows[i]; return g ? <ExcRow g={g} /> : <RowSkeleton />; }, [rows]);
  const E = EVT.exc;
  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <Loading />;
  const info = q.data.info;
  if (q.data.rows.length === 0) return <div className="kp-scroll"><EmptyState icon="check" title={E.none} text={E.noneText} /></div>;
  const sel = rows[Math.min(active, rows.length - 1)];
  return (
    <div className="kp-scroll">
      {q.data.lostEvents > 0 && <InlineAlert tone="warn">{EVT.lost(spaced(q.data.lostEvents))}</InlineAlert>}
      {info?.capped && <InlineAlert tone="info">{E.capped}</InlineAlert>}
      {info && <p className="kp-sub">{E.total(spaced(info.total))}. {info.firstChance && E.firstChance}</p>}
      {source && <SectionCard title={E.rate}><TimeChart source={source} version={0} height={110} summary={E.rateSummary} series={[{ index: 0, label: E.rate, color: '--prof-exc', unit: 'count/s', fill: true }]} /></SectionCard>}
      <label className="kp-check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> {E.myCode}</label>
      {rows.length === 0 ? <EmptyState icon="check" title={E.noneMine} text={E.noneMineText} /> : (
        <div className="kp-table kp-fixed-h">
          <div className="kp-exr kp-ty-head" role="row"><span className="kp-th">{E.type}</span><span className="kp-th" data-align="right">{E.count}</span><span className="kp-th" data-align="right">{E.last}</span><span className="kp-th">{E.where}</span></div>
          <VirtualList count={rows.length} renderRow={renderRow} rowHeight={30} ariaLabel={E.aria} className="kp-vlist" activeIndex={Math.min(active, rows.length - 1)} onActiveIndexChange={setActive} />
        </div>
      )}
      {sel && (
        <SectionCard title={E.details}>
          <dl className="kp-kv"><dt>{E.type}</dt><dd dir="auto">{sel.typeName}</dd><dt>{E.message}</dt><dd dir="auto">{sel.message || '—'}</dd>
            <dt>{E.first}</dt><dd>{formatMs(sel.firstMs)}</dd><dt>{E.lastThrown}</dt><dd>{formatMs(sel.lastMs)}</dd><dt>{E.site}</dt><dd dir="auto">{where(sel.topMethod, sel.file, sel.line)}</dd></dl>
          <p className="kp-muted">{E.stackNote}</p>
          <p className="kp-muted">{E.tip}</p>
          {sel.topMethod ? <button type="button" className="kp-btn-link" onClick={() => void goToSource({ ...sel.topMethod!, file: sel.file ?? sel.topMethod!.file, line: sel.line ?? sel.topMethod!.line })}>{E.goto}</button> : <span className="kp-muted">{E.noSource}</span>}
        </SectionCard>
      )}
    </div>
  );
}

// ---------------- Locks ----------------
function Locks() {
  const { queries, rev } = useRuntimeCtx();
  const q = useQuery(queries, rev, (r) => r.locks({ limit: 100 }), []);
  const L = EVT.locks;
  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <Loading />;
  if (q.data.rows.length === 0) return <div className="kp-scroll"><EmptyState icon="check" title={L.none} text={L.noneText} /></div>;
  const info = q.data.info;
  return (
    <div className="kp-scroll">
      <p className="kp-sub">{L.help} <ExplainPopover text={L.totalTip} /></p>
      {q.data.rows.some((r) => r.estimated) && <InlineAlert tone="info">{L.estimatedHelp}</InlineAlert>}
      {info && info.contentions > 0 && <dl className="kp-stats"><Stat label={L.waits} value={spaced(info.contentions)} /><Stat label={L.total} value={formatMs(info.totalWaitMs)} hint={L.totalTip} /></dl>}
      <SectionCard title={L.site}>
        <table className="kp-simple-table"><caption className="kp-sr">{L.aria}</caption>
          <thead><tr><th scope="col">{L.site}</th><th scope="col" className="kp-num">{L.waits}</th><th scope="col" className="kp-num" title={L.totalTip}>{L.total}</th><th scope="col" className="kp-num">{L.max}</th><th scope="col" className="kp-num">{L.threads}</th></tr></thead>
          <tbody>{q.data.rows.map((r) => (
            <tr key={r.id}><td dir="auto">{r.method ? <button type="button" className="kp-link" onClick={() => void goToSource({ ...r.method!, file: r.file ?? r.method!.file, line: r.line ?? r.method!.line })} title={L.goto}>{where(r.method, r.file, r.line)}</button> : <span className="kp-muted">{L.unknownSite}</span>}{r.estimated && <> <Badge kind="suspected">{L.estimated}</Badge></>}</td>
              <td className="kp-num">{spaced(r.contentions)}</td><td className="kp-num">{formatMs(r.totalWaitMs)}</td><td className="kp-num">{formatMs(r.maxWaitMs)}</td><td className="kp-num">{r.threads}</td></tr>
          ))}</tbody></table>
      </SectionCard>
      {info && info.threads.length > 0 && (
        <SectionCard title={L.perThread}>
          <ul className="kp-list">{info.threads.slice(0, 20).map((t) => <li key={t.threadId}><span>{L.thread(t.threadId)}</span><span className="kp-muted">{spaced(t.contentions)} · {formatMs(t.waitMs)}</span></li>)}</ul>
        </SectionCard>
      )}
    </div>
  );
}

// ---------------- Thread pool ----------------
const ThreadRowView = memo(function ThreadRowView({ t }: { t: ThreadListRow }) {
  return (
    <div className="kp-thr">
      <span className="kp-ellipsis" dir="auto">{t.name ?? `#${t.threadId}`}</span><span>{t.role}</span>
      <span className="kp-num">{Math.round(t.runningPercent)} %</span><span className="kp-num">{Math.round(t.waitingPercent)} %</span><span className="kp-num">{Math.round(t.nativePercent)} %</span>
    </div>
  );
});

function Pool() {
  const { queries, rev } = useRuntimeCtx();
  const q = useQuery(queries, rev, (r) => r.threads({ limit: 200 }), []);
  const P = EVT.pool;
  const src = useMemo(() => {
    const ss = ['pool.threads', 'pool.active', 'pool.queue'].map((id) => q.data?.series?.find((s) => s.id === id));
    const first = ss.find(Boolean);
    return first ? new ArraySource(first.t, ss.map((s) => s?.v ?? [])) : null;
  }, [q.data]);
  const rows = q.data?.rows ?? [];
  const renderRow = useCallback((i: number) => { const t = rows[i]; return t ? <ThreadRowView t={t} /> : <RowSkeleton />; }, [rows]);
  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <Loading />;
  const st = q.data.info?.starvation;
  if (!src && rows.length === 0) return <div className="kp-scroll"><EmptyState icon="threads" title={P.none} text={P.noneText} /></div>;
  return (
    <div className="kp-scroll">
      {st && <InlineAlert tone={st.suspected ? 'warn' : 'ok'} title={st.suspected ? P.starving : P.healthy}>
        {st.suspected ? `${P.starvingText} ${st.reason}` : st.reason}
        {st.maxQueueLength !== null && <> {P.maxQueue(spaced(st.maxQueueLength))}.</>}{st.maxWorkerThreads !== null && <> {P.maxThreads(spaced(st.maxWorkerThreads))}.</>}{st.blockingAdjustments > 0 && <> {P.adjustments(spaced(st.blockingAdjustments))}.</>}
      </InlineAlert>}
      {src && <SectionCard title={<>{P.threads} · {P.queue}</>}><TimeChart source={src} version={0} height={140} summary={P.summary} series={[{ index: 0, label: P.threads, color: '--prof-cpu', unit: 'threads' }, { index: 1, label: P.active, color: '--prof-alloc', unit: 'threads' }, { index: 2, label: P.queue, color: '--prof-exc', unit: 'items', fill: true }]} /></SectionCard>}
      {rows.length > 0 && (
        <SectionCard title={P.threadList}>
          <div className="kp-table kp-fixed-h">
            <div className="kp-thr kp-ty-head" role="row"><span className="kp-th">{P.thread}</span><span className="kp-th">{P.role}</span><span className="kp-th" data-align="right">{P.running}</span><span className="kp-th" data-align="right">{P.waiting}</span><span className="kp-th" data-align="right">{P.native}</span></div>
            <VirtualList count={rows.length} renderRow={renderRow} rowHeight={28} ariaLabel={P.aria} className="kp-vlist" />
          </div>
        </SectionCard>
      )}
    </div>
  );
}

// ---------------- Startup ----------------
function Startup() {
  const { queries, rev } = useRuntimeCtx();
  const q = useQuery(queries, rev, (r) => r.startup(), []);
  const S = EVT.startup;
  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <Loading />;
  const i = q.data.info;
  if (!i || (i.timeToMainMs === null && i.jittedMethods === 0 && i.assembliesLoaded === 0)) return <div className="kp-scroll"><EmptyState icon="events" title={S.none} text={S.noneText} /></div>;
  const ms = (v: number | null): string => (v === null ? S.unknown : formatMs(v));
  return (
    <div className="kp-scroll">
      <p className="kp-sub">{S.help}</p>
      <dl className="kp-stats">
        <Stat label={S.timeToMain} value={ms(i.timeToMainMs)} />
        <Stat label={S.jit} value={`${spaced(i.jittedMethods)}${i.precompiledPercent !== null ? ` · ${Math.round(i.precompiledPercent)} % ${S.precompiled.toLowerCase()}` : ''}`} />
        <Stat label={S.jitTotal} value={ms(i.jitTotalMs)} />
        <Stat label={S.assemblies} value={`${spaced(i.assembliesLoaded)}${i.assemblyLoadTotalMs !== null ? ` · ${formatMs(i.assemblyLoadTotalMs)}` : ''}`} />
      </dl>
      {q.data.rows.length > 0 && (
        <SectionCard title={S.slowJit}>
          <table className="kp-simple-table"><caption className="kp-sr">{S.aria}</caption>
            <thead><tr><th scope="col">{S.method}</th><th scope="col">{S.module}</th><th scope="col" className="kp-num">{S.time}</th></tr></thead>
            <tbody>{q.data.rows.slice(0, 30).map((r: JitRow, idx) => <tr key={`${r.name}${idx}`}><td dir="auto">{r.name}</td><td className="kp-muted">{r.module}</td><td className="kp-num">{formatMs(r.durationMs)}</td></tr>)}</tbody></table>
        </SectionCard>
      )}
      {i.slowestAssemblies.length > 0 && (
        <SectionCard title={S.slowAsm}>
          <table className="kp-simple-table"><caption className="kp-sr">{S.asmAria}</caption>
            <thead><tr><th scope="col">{S.assembliesList}</th><th scope="col" className="kp-num">{S.time}</th></tr></thead>
            <tbody>{i.slowestAssemblies.map((a) => <tr key={a.name}><td dir="auto">{a.name}</td><td className="kp-num">{a.durationMs === null ? S.unknown : formatMs(a.durationMs)}</td></tr>)}</tbody></table>
        </SectionCard>
      )}
    </div>
  );
}

// ---------------- Event log ----------------
const LOG_LIMIT = 2000;
const LogRow = memo(function LogRow({ m }: { m: MarkerRow }) {
  return (
    <div className="kp-log-row">
      <span className="kp-num">{formatMs(m.startMs)}</span><span><Badge kind="info">{MARKER_NAME[m.kind]}</Badge></span>
      <span className="kp-ellipsis" dir="auto" title={m.label}>{m.label}{m.count > 1 ? ` ×${spaced(m.count)}` : ''}</span><span className="kp-num">{m.durationMs > 0 ? formatMs(m.durationMs) : ''}</span>
    </div>
  );
});

function EventLog() {
  const { queries, rev } = useRuntimeCtx();
  const q = useQuery(queries, rev, (r) => r.markers({ limit: LOG_LIMIT }), []);
  const [kind, setKind] = useState<MarkerRow['kind'] | 'all'>('all');
  const [text, setText] = useState('');
  const rows = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (q.data?.rows ?? []).filter((m) => (kind === 'all' || m.kind === kind) && (!t || m.label.toLowerCase().includes(t))).sort((a, b) => a.startMs - b.startMs);
  }, [q.data, kind, text]);
  const renderRow = useCallback((i: number) => { const m = rows[i]; return m ? <LogRow m={m} /> : <RowSkeleton />; }, [rows]);
  const G = EVT.log;
  if (q.error) return <div className="kp-scroll"><ErrorBlock error={q.error} reload={q.reload} /></div>;
  if (!q.data) return <Loading />;
  return (
    <div className="kp-scroll kp-fill">
      <p className="kp-sub">{G.help}</p>
      <div className="kp-tools">
        <label className="kp-check">{G.kind} <select className="input kp-select" value={kind} onChange={(e) => setKind(e.target.value as MarkerRow['kind'] | 'all')} aria-label={G.levelLabel}>
          <option value="all">{G.all}</option>{(Object.keys(MARKER_NAME) as MarkerRow['kind'][]).map((k) => <option key={k} value={k}>{MARKER_NAME[k]}</option>)}</select></label>
        <input className="input kp-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={G.searchPh} aria-label={G.search} />
        <span className="kp-muted" role="status">{G.shown(spaced(rows.length), spaced(q.data.total))}</span>
      </div>
      {rows.length === 0 ? <EmptyState icon="events" title={G.none} text={G.noneText} /> : (
        <div className="kp-table kp-grow">
          <div className="kp-log-row kp-ty-head" role="row"><span className="kp-th" data-align="right">{G.time}</span><span className="kp-th">{G.kind}</span><span className="kp-th">{G.event}</span><span className="kp-th" data-align="right">Length</span></div>
          <VirtualList count={rows.length} renderRow={renderRow} rowHeight={26} ariaLabel={G.aria} className="kp-vlist" />
        </div>
      )}
    </div>
  );
}

export function EventsShell() { return <Shell />; }

function Shell() {
  const [tab, setTab] = useState<Tab>('exceptions');
  const nonce = useFocus((s) => s.nonce);
  useEffect(() => {
    const ev = useFocus.getState().event;
    if (ev?.kind === 'exception') setTab('exceptions');
    else if (ev?.kind === 'contention') setTab('locks');
  }, [nonce]);
  return (
    <div className="kp-page">
      <div className="kp-cpu-head"><Segmented<Tab> label={EVT.title} value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t, label: EVT.tabs[t] }))} /></div>
      {tab === 'exceptions' ? <Exceptions /> : tab === 'locks' ? <Locks /> : tab === 'pool' ? <Pool /> : tab === 'startup' ? <Startup /> : <EventLog />}
    </div>
  );
}

/** The Events page: exceptions, lock waits, thread pool, startup (JIT / assemblies) and a filtered event log. */
export default function EventsView() {
  return <RuntimeProvider icon="events" title={EVT.noSession} text={EVT.noSessionText}><Shell /></RuntimeProvider>;
}
