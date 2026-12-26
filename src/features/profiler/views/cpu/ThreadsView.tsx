import { memo, useCallback, useMemo } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import { useCpuStore } from '../../cpu/cpuStore';
import { threadKind, type ThreadKind } from '../../cpu/names';
import { useFetch } from '../../cpu/useCpu';
import type { ThreadRow } from '../../host/protocol';
import { CPU } from '../../strings.cpu';
import { formatMs, formatPercent } from '../../ui/kit/chartMath';
import { Delayed, EmptyState, InlineAlert, KpIcon, Skeleton } from '../../ui/kit/kit';
import { CpuProvider } from './CpuProvider';
import { CoachMark, PlainHead } from './parts';

const KIND_TEXT: Record<ThreadKind, string> = { ui: CPU.badges.ui, main: CPU.badges.main, pool: CPU.badges.pool, other: CPU.badges.other, idle: CPU.badges.idle };
const share = (part: number, whole: number): number => (whole > 0 ? Math.min(100, (part / whole) * 100) : 0);

const Row = memo(function Row({ t, picked, onPick }: { t: ThreadRow; picked: boolean; onPick(t: ThreadRow): void }) {
  const kind = threadKind(t);
  const running = share(t.runningMs, t.ms);
  const waiting = share(t.waitSamples, t.samples);
  const native = share(t.nativeSamples, t.samples);
  return (
    <div className="kp-thr" data-ui={t.isUi || undefined} data-picked={picked || undefined} onClick={() => onPick(t)}>
      <span><span className="kp-thr-kind" data-kind={kind}>{KIND_TEXT[kind]}</span></span>
      <span className="kp-thr-name" dir="auto">{t.role} <span className="kp-muted">#{t.threadId}</span>{t.uiConfidence && <span className="kp-pill">{CPU.threads.uiSuspected(t.uiConfidence)}</span>}</span>
      <span className="kp-thr-bar" role="img" aria-label={CPU.threads.barLabel(formatPercent(running), formatPercent(waiting), formatPercent(native))} data-tooltip={CPU.threads.noSparkline}>
        <i data-part="run" style={{ width: `${running}%` }} /><i data-part="wait" style={{ width: `${Math.min(waiting, 100 - running)}%` }} /><i data-part="native" style={{ width: `${Math.min(native, Math.max(0, 100 - running - waiting))}%` }} />
      </span>
      <span className="kp-num">{formatPercent(running)}</span>
      <span className="kp-num kp-opt">{formatPercent(waiting)}</span>
      <span className="kp-num kp-opt">{formatMs(t.ms)}</span>
      <span className="kp-num kp-opt">{formatMs(t.startMs)}–{formatMs(t.endMs)}</span>
    </div>
  );
});

function Threads() {
  const data = useFetch((q) => q.threads(), []);
  const picked = useCpuStore((s) => s.threads);
  const set = useCpuStore((s) => s.set);
  const setView = useCpuStore.getState;
  void setView;
  const rows = useMemo(() => (data.data?.rows ?? []).slice().sort((a, b) => Number(b.isUi) - Number(a.isUi) || b.runningMs - a.runningMs), [data.data]);
  const onPick = useCallback((t: ThreadRow) => set({ threads: [t.threadId] }), [set]);
  const renderRow = useCallback((i: number) => <Row t={rows[i]!} picked={picked?.length === 1 && picked[0] === rows[i]!.threadId} onPick={onPick} />, [rows, picked, onPick]);
  const ui = rows.find((t) => t.isUi);

  if (data.error) return <div className="kp-scroll"><InlineAlert tone="bad" title={data.error.message} actions={<Button size="sm" onClick={data.reload}>{CPU.retry}</Button>}>{data.error.hint}</InlineAlert></div>;
  if (!data.data) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={20} /></Delayed></div>;
  return (
    <div className="kp-threads">
      <div className="kp-hs-tools"><h3 className="kp-card-title">{CPU.threads.title}</h3><span className="kp-muted">{CPU.threads.intro}</span><span className="kp-grow" />
        {picked && <Button size="sm" onClick={() => set({ threads: null })}>{CPU.threads.clear}</Button>}
      </div>
      <CoachMark id="threads" text={CPU.coach.threads} />
      {picked && <InlineAlert tone="info">{CPU.threads.selected}</InlineAlert>}
      {ui && <InlineAlert tone="info" title={<><KpIcon name="info" size={14} /> {CPU.badges.ui}</>}>{CPU.threads.uiWhy}</InlineAlert>}
      <div className="kp-thr kp-thr-head" role="row">
        <PlainHead label={CPU.threads.kind} tip={CPU.threads.intro} /><PlainHead label={CPU.threads.name} tip={CPU.threads.intro} /><PlainHead label={CPU.threads.share} tip={CPU.threads.noSparkline} />
        <PlainHead label={CPU.threads.share} tip={CPU.threads.noSparkline} align="end" /><PlainHead label={CPU.threads.wait} tip={CPU.threads.noSparkline} align="end" /><PlainHead label={CPU.threads.time} tip={CPU.timeHelp} align="end" /><PlainHead label={CPU.threads.life} tip={CPU.timeHelp} align="end" />
      </div>
      <div className="kp-hs-list">
        {rows.length === 0 ? <EmptyState icon="threads" title={CPU.threads.none} /> : <VirtualList count={rows.length} renderRow={renderRow} rowHeight={30} ariaLabel={CPU.threads.title} className="kp-vlist" />}
      </div>
    </div>
  );
}

/** The Threads page: every thread with its kind and running / waiting share; a click filters the CPU views to that thread. */
export default function ThreadsView() {
  return <CpuProvider><Threads /></CpuProvider>;
}
