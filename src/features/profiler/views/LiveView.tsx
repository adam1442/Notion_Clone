import { useMemo } from 'react';
import { Button } from '@/ui/Button';
import { usePowerSaveOn } from '@/features/resources/powerSave';
import { useRunTargets } from '../targets';
import { formatByUnit, formatMB, formatPercent, type Domain } from '../ui/kit/chartMath';
import { TimeChart, Sparkline, type ChartSeries } from '../ui/kit/charts';
import { Badge, EmptyState, InlineAlert, KpIcon, MetricCard, SectionCard } from '../ui/kit/kit';
import { liveFeed, liveIndex, liveRing, useLive, type LiveSeriesId } from '../store/liveStore';
import { useSnapshot } from '../session/snapshot';
import { currentPid, markMoment, snapshotOf } from '../session/service';
import { useRecording } from '../store/recordingStore';
import { useProfilerUi } from '../store/uiStore';
import { UI } from '../strings.ui';
import { TOPICS } from '../model/topics';
import { useTargets } from './TargetPicker';
import { useLiveFeed } from './useLiveFeed';

const S = (id: LiveSeriesId, label: string, color: string, unit: string, fill = false): ChartSeries => ({ index: liveIndex(id), label, color, unit, fill });
const CPU_CHART = [S('cpu', 'CPU usage', '--prof-cpu', '%', true), S('gcTime', 'Time in GC', '--prof-gc', '%')];
const MEM_CHART = [S('workingSet', 'Working set', '--prof-alloc', 'bytes', true), S('gcHeap', 'GC heap', '--prof-gc', 'bytes')];
const RATE_CHART = [S('exceptions', 'Exceptions/s', '--prof-exc', 'count/s'), S('queue', 'Pool queue', '--prof-lock', 'items'), S('locks', 'Lock waits/s', '--prof-idle', 'count/s')];

/** A card with its own narrow subscription: only it re-renders when its value changes. */
function Card({ id, label, help, topic, pick, fmt, color }: { id: LiveSeriesId; label: string; help: string; topic: 'cpu' | 'memory' | 'gc' | 'exceptions'; pick(s: NonNullable<ReturnType<typeof useLive.getState>['latest']>): number | null; fmt(v: number): string; color: string }) {
  const v = useLive((s) => (s.latest ? pick(s.latest) : null));
  const version = useLive((s) => s.version);
  const show = useProfilerUi((s) => s.showExplain);
  return <MetricCard label={label} value={v === null ? '—' : fmt(v)} help={help} onLearnMore={() => show(TOPICS[topic])} spark={<Sparkline source={liveRing} series={liveIndex(id)} color={color} version={version} label={`${label} over the last minutes`} />} />;
}

function Charts() {
  const version = useLive((s) => s.version);
  const marks = useLive((s) => s.marks);
  const dom: Domain = useMemo(() => {
    const n = liveRing.length;
    if (n === 0) return { from: 0, to: 1 };
    const to = liveRing.timeAt(n - 1);
    return { from: Math.max(liveRing.timeAt(0), to - 300_000), to: Math.max(to, liveRing.timeAt(0) + 1) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  const chartMarks = useMemo(() => marks.map((m) => ({ t: m.tMs, label: m.label })), [marks]);
  const common = { source: liveRing, version, domain: dom, marks: chartMarks, height: 150 } as const;
  return (
    <>
      <SectionCard title={UI.live.cpu}><TimeChart {...common} series={CPU_CHART} yMax={100} summary="CPU usage and time in garbage collection, last 5 minutes" /></SectionCard>
      <SectionCard title={UI.live.memory}><TimeChart {...common} series={MEM_CHART} summary="Working set and GC heap size, last 5 minutes" /></SectionCard>
      <SectionCard title={`${UI.live.exceptions} · ${UI.live.threadPool}`}><TimeChart {...common} series={RATE_CHART} summary="Exceptions per second, thread-pool queue and lock waits, last 5 minutes" /></SectionCard>
    </>
  );
}

export default function LiveView({ compact = false }: { compact?: boolean }) {
  const status = useLive((s) => s.status);
  const message = useLive((s) => s.message);
  const paused = useLive((s) => s.paused);
  const dropped = useLive((s) => s.dropped);
  const gc = useLive((s) => (s.latest ? `${s.latest.gen0 ?? 0} / ${s.latest.gen1 ?? 0} / ${s.latest.gen2 ?? 0}` : '—'));
  const powerSave = usePowerSaveOn();
  const snap = useSnapshot();
  const recording = useRecording((s) => s.m.state === 'recording');
  const { options } = useTargets();
  const runs = useRunTargets();
  const setTarget = useProfilerUi((s) => s.setTarget);
  const pid = useLive((s) => s.pid);
  const { target } = useTargets();
  const wantPid = target?.kind === 'process' ? target.pid : null;
  // Subscribes while this page is mounted and visible; unmounting (or hiding the window) unsubscribes.
  useLiveFeed(wantPid, !compact);

  if (!wantPid && !pid && !recording) {
    return (
      <div className="kp-scroll">
        <EmptyState icon="live" title={UI.live.title} text={UI.live.noTarget} action={
          <div className="kp-row">{runs.length ? runs.map((r) => <Button key={r.key} dir="auto" onClick={() => setTarget(`pid:${r.pid}`)}>{r.label}</Button>) : <span className="kp-muted">{options.length ? '' : UI.header.noTargets}</span>}</div>
        } />
      </div>
    );
  }
  const cpu = (v: number): string => formatPercent(v);
  if (compact) {
    return (
      <div className="kp-grid">
        <Card id="cpu" label={UI.live.cpu} help={UI.live.cpuHelp} topic="cpu" pick={(s) => s.cpuPercent} fmt={cpu} color="--prof-cpu" />
        <Card id="workingSet" label={UI.live.workingSet} help={UI.live.memoryHelp} topic="memory" pick={(s) => s.workingSetBytes} fmt={formatMB} color="--prof-alloc" />
        <MetricCard label={`${UI.live.gc} (0 / 1 / 2)`} value={gc} help={UI.live.gcHelp} />
        <Card id="exceptions" label={UI.live.exceptions} help={UI.live.excHelp} topic="exceptions" pick={(s) => s.exceptionsPerSec} fmt={(v) => formatByUnit(v, 'count/s')} color="--prof-exc" />
      </div>
    );
  }
  return (
    <div className="kp-scroll">
      <div className="kp-row">
        <div className="kp-hero-text"><h2 className="kp-title">{UI.live.title}</h2><p className="kp-sub">{UI.live.sub} {UI.live.fiveMin}.</p></div>
        <Badge kind="estimated" title="Allocation rate is an estimate">{status === 'on' ? (paused ? UI.live.paused : 'Live') : status === 'connecting' ? UI.live.waiting : status}</Badge>
        <Button size="sm" onClick={() => liveFeed.setPaused(!paused)} disabled={status !== 'on'}><KpIcon name={paused ? 'play' : 'pause'} size={13} /> {paused ? UI.live.resume : UI.live.pause}</Button>
        <Button size="sm" onClick={() => liveFeed.clear()}><KpIcon name="trash" size={13} /> {UI.live.clear}</Button>
        <Button size="sm" onClick={() => { const p = currentPid(); if (p) void snapshotOf(p); }} loading={snap.busy} disabled={status !== 'on'}><KpIcon name="snapshot" size={13} /> {UI.live.snapshot}</Button>
        <Button size="sm" onClick={() => markMoment()} disabled={status !== 'on'}><KpIcon name="flag" size={13} /> {UI.live.mark}</Button>
      </div>
      {snap.busy && <InlineAlert tone="info" live>{UI.live.snapshotBusy}</InlineAlert>}
      {snap.error && <InlineAlert tone="bad" title={UI.notify.failedTitle}>{snap.error}</InlineAlert>}
      {status === 'ended' && <InlineAlert tone="warn">{message ?? UI.live.ended}</InlineAlert>}
      {status === 'error' && <InlineAlert tone="bad">{message}</InlineAlert>}
      {powerSave && <InlineAlert tone="info">{UI.live.slowRate}</InlineAlert>}
      {dropped > 0 && <InlineAlert tone="info">{UI.live.droppedSamples(dropped)}</InlineAlert>}
      <div className="kp-grid">
        <Card id="cpu" label={UI.live.cpu} help={UI.live.cpuHelp} topic="cpu" pick={(s) => s.cpuPercent} fmt={cpu} color="--prof-cpu" />
        <Card id="workingSet" label={UI.live.workingSet} help={UI.live.memoryHelp} topic="memory" pick={(s) => s.workingSetBytes} fmt={formatMB} color="--prof-alloc" />
        <Card id="gcHeap" label={UI.live.gcHeap} help={UI.live.memoryHelp} topic="memory" pick={(s) => s.gcHeapBytes} fmt={formatMB} color="--prof-gc" />
        <MetricCard label={`${UI.live.gc} (gen 0 / 1 / 2)`} value={gc} help={UI.live.gcHelp} />
        <Card id="alloc" label={UI.live.alloc} help={UI.live.allocHelp} topic="gc" pick={(s) => s.allocBytesPerSec} fmt={(v) => formatByUnit(v, 'bytes/s')} color="--prof-alloc" />
        <Card id="exceptions" label={UI.live.exceptions} help={UI.live.excHelp} topic="exceptions" pick={(s) => s.exceptionsPerSec} fmt={(v) => formatByUnit(v, 'count/s')} color="--prof-exc" />
        <Card id="queue" label={UI.live.threadPool} help={UI.live.poolHelp} topic="cpu" pick={(s) => s.threadPoolQueue} fmt={(v) => String(Math.round(v))} color="--prof-lock" />
      </div>
      <Charts />
    </div>
  );
}
