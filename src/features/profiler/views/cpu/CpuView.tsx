import { lazy, Suspense, useMemo, type ChangeEvent } from 'react';
import { Button } from '@/ui/Button';
import { useCpuStore, type CpuTab } from '../../cpu/cpuStore';
import { buildTakeaway, type ThreadScope } from '../../cpu/takeaway';
import { useCpuCtx, useFetch } from '../../cpu/useCpu';
import type { ThreadRow } from '../../host/protocol';
import { useProfilerUi } from '../../store/uiStore';
import { CPU } from '../../strings.cpu';
import { Delayed, ExplainPopover, InlineAlert, KpIcon, Segmented, Skeleton } from '../../ui/kit/kit';
import { CpuProvider } from './CpuProvider';
import { CoachMark } from './parts';
import { EXPLAIN } from './explain';

const HotSpotsView = lazy(() => import('./HotSpotsView'));
const CallTreeView = lazy(() => import('./CallTreeView'));
const FlameGraphView = lazy(() => import('./FlameGraphView'));
const CallersView = lazy(() => import('./CallersView'));

const TABS: readonly CpuTab[] = ['hotspots', 'calltree', 'flame', 'callers'];

/** Which thread scope a selection of thread ids is (for the takeaway sentence and the selector). */
export function scopeOf(threads: number[] | null, all: readonly ThreadRow[]): ThreadScope {
  if (!threads || threads.length === 0) return 'all';
  const same = (ids: number[]): boolean => ids.length === threads.length && ids.every((i) => threads.includes(i));
  if (same(all.filter((t) => t.isUi).map((t) => t.threadId))) return 'ui';
  if (same(all.filter((t) => t.isThreadPool).map((t) => t.threadId))) return 'pool';
  return 'one';
}

const encode = (threads: number[] | null, all: readonly ThreadRow[]): string => {
  const scope = scopeOf(threads, all);
  return scope === 'all' ? 'all' : scope === 'one' ? `t:${threads![0]}` : scope;
};

function Toolbar({ threads }: { threads: readonly ThreadRow[] }) {
  const { myCode } = useCpuCtx();
  const st = useCpuStore();
  const value = encode(st.threads, threads);
  const onThread = (e: ChangeEvent<HTMLSelectElement>): void => {
    const v = e.target.value;
    st.set({ threads: v === 'all' ? null : v === 'ui' ? threads.filter((t) => t.isUi).map((t) => t.threadId) : v === 'pool' ? threads.filter((t) => t.isThreadPool).map((t) => t.threadId) : [Number(v.slice(2))] });
  };
  const hasUi = threads.some((t) => t.isUi);
  const hasPool = threads.some((t) => t.isThreadPool);
  const busy = threads.filter((t) => t.samples > t.idleSamples).slice(0, 60);
  return (
    <div className="kp-cpu-tools">
      <label className="kp-check" data-tooltip={CPU.filters.myCodeTip}><input type="checkbox" checked={myCode} onChange={(e) => st.set({ myCode: e.target.checked })} /> {CPU.filters.myCode}</label>
      <label className="kp-check" data-tooltip={CPU.filters.hideIdleTip}><input type="checkbox" checked={!st.includeIdle} onChange={(e) => st.set({ includeIdle: !e.target.checked })} /> {CPU.filters.hideIdle}</label>
      <span className="kp-tool-group">
        <Segmented
          label={CPU.filters.samples} size="sm" value={st.samples} onChange={(v) => st.set({ samples: v })}
          options={[{ value: 'running', label: CPU.filters.running, title: CPU.filters.runningTip }, { value: 'all', label: CPU.filters.all, title: CPU.filters.allTip }]}
        />
        <ExplainPopover text={CPU.filters.samplesHelp} label={CPU.filters.samplesHelp.slice(0, 0) || 'Why does a sleeping method show up in All samples?'} />
      </span>
      <label className="kp-tool-group" data-tooltip={CPU.filters.threadTip}>
        <span className="kp-muted">{CPU.filters.thread}</span>
        <select className="input kp-select" value={value} onChange={onThread} aria-label={CPU.filters.thread}>
          <option value="all">{CPU.filters.allThreads}</option>
          {hasUi && <option value="ui">{CPU.filters.uiThread}</option>}
          {hasPool && <option value="pool">{CPU.filters.poolThreads}</option>}
          {busy.map((t) => <option key={t.threadId} value={`t:${t.threadId}`}>{`${t.role} #${t.threadId}`}</option>)}
        </select>
      </label>
      <span className="kp-muted kp-time-label" data-tooltip={CPU.timeHelp}>{CPU.timeLabel}</span>
    </div>
  );
}

function Banner() {
  const { myCode } = useCpuCtx();
  const samples = useCpuStore((s) => s.samples);
  const threadsSel = useCpuStore((s) => s.threads);
  const setTab = useCpuStore((s) => s.set);
  const threads = useFetch((q) => q.threads(), []);
  const top = useFetch((q) => q.hotSpots({ limit: 5, sort: { key: 'exclusive', desc: true }, myCodeOnly: myCode }), [myCode]);
  const rows = threads.data?.rows ?? [];
  const take = useMemo(() => (top.data ? buildTakeaway({ top: top.data.rows, summary: top.data.summary, scope: scopeOf(threadsSel, rows), samples }) : null), [top.data, threadsSel, rows, samples]);
  const d = top.data;
  return (
    <>
      <Toolbar threads={rows} />
      {d && (d.lostEvents > 0 || d.partial) && <InlineAlert tone="warn">{d.lostEvents > 0 ? CPU.quality.lost(d.lostEvents) : CPU.quality.partial}</InlineAlert>}
      {take && (
        <p className="kp-takeaway" data-tone={take.tone} role="status">
          <KpIcon name={take.tone === 'warn' ? 'warn' : 'info'} size={16} />
          <span>{take.before}{take.method && <code className="kp-takeaway-m" dir="auto">{take.method}</code>}{take.after}</span>
          {take.methodId !== null && <Button size="sm" variant="ghost" onClick={() => setTab({ tab: 'hotspots' })}>{CPU.takeaway.goto}</Button>}
        </p>
      )}
    </>
  );
}

function Shell() {
  const tab = useCpuStore((s) => s.tab);
  const set = useCpuStore((s) => s.set);
  const showExplain = useProfilerUi((s) => s.showExplain);
  const explain = tab === 'hotspots' || tab === 'calltree' || tab === 'flame' ? EXPLAIN[tab] : null;
  return (
    <div className="kp-cpu" data-tab={tab}>
      <div className="kp-cpu-head">
        <Segmented<CpuTab> label={CPU.title} value={tab} onChange={(v) => set({ tab: v })} options={TABS.map((t) => ({ value: t, label: CPU.tabs[t], title: CPU.tabTips[t] }))} />
        {explain && <Button size="sm" variant="ghost" onClick={() => showExplain(explain)}><KpIcon name="help" size={14} /> {CPU.explain.open}</Button>}
      </div>
      <Banner />
      <CoachMark id={tab} text={CPU.coach[tab]} />
      <div className="kp-cpu-body">
        <Suspense fallback={<Delayed><Skeleton rows={6} height={18} /></Delayed>}>
          {tab === 'hotspots' ? <HotSpotsView /> : tab === 'calltree' ? <CallTreeView /> : tab === 'flame' ? <FlameGraphView /> : <CallersView />}
        </Suspense>
      </div>
    </div>
  );
}

/** The CPU page: Hot spots, Call tree, Flame graph, Callers & callees. */
export default function CpuView() {
  return <CpuProvider><Shell /></CpuProvider>;
}
