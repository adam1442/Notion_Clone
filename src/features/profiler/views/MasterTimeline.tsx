import { useMemo } from 'react';
import { useRecording } from '../store/recordingStore';
import { useTimeline } from '../store/timelineStore';
import { useTimeRange } from '../store/uiStore';
import { UI } from '../strings.ui';
import { formatMs } from '../ui/kit/chartMath';
import { TimeChart, type ChartSeries } from '../ui/kit/charts';
import { ExplainPopover } from '../ui/kit/kit';

const SERIES: ChartSeries[] = [{ index: 0, label: 'CPU usage', color: '--prof-cpu', unit: '%', fill: true }];

/**
 * The master timeline: shown once a session is open, for every view. Dragging selects `{fromMs,toMs}` in the shared
 * `useTimeRange` store; every view reads it. Marks: exceptions, freezes, lock waits, snapshots and the user's bookmarks (GC
 * has its own page).
 */
export default function MasterTimeline() {
  const cpu = useTimeline((s) => s.cpu);
  const markers = useTimeline((s) => s.markers);
  const durationMs = useTimeline((s) => s.durationMs);
  const bookmarks = useRecording((s) => s.bookmarks);
  const range = useTimeRange((s) => s.range);
  const set = useTimeRange((s) => s.set);
  const marks = useMemo(() => [...markers.filter((m) => m.kind !== 'gc').map((m) => ({ t: m.startMs, label: m.label })), ...bookmarks.map((t) => ({ t, label: UI.live.mark }))], [markers, bookmarks]);
  if (!cpu) return null;
  return (
    <div className="kp-timeline">
      <div className="kp-timeline-head">
        <span>{UI.overview.timeline} <ExplainPopover text={UI.overview.timelineHelp} /></span>
        {range ? <span>{formatMs(range.fromMs)} – {formatMs(range.toMs)} · <button type="button" className="kp-link" onClick={() => set(null)}>Clear</button></span> : <span>{formatMs(durationMs)}</span>}
      </div>
      <TimeChart source={cpu} series={SERIES} version={0} height={86} yMax={100} brush={range} onBrush={set} marks={marks} summary="Timeline of the recording: CPU usage with marks for events. Drag to select a time range." />
    </div>
  );
}
