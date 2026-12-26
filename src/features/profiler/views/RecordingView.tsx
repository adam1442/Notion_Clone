import { Button } from '@/ui/Button';
import { recorder } from '../session/service';
import { useRecording } from '../store/recordingStore';
import { useLiveFeedPid } from './liveBridge';
import { UI } from '../strings.ui';
import { formatClock, formatMB } from '../ui/kit/chartMath';
import { ExplainPopover, InlineAlert, SectionCard, Skeleton } from '../ui/kit/kit';
import { useProfilerUi } from '../store/uiStore';
import { TOPICS } from '../model/topics';
import LiveView from './LiveView';

/** Everything between pressing Record and the finished analysis: progress, lost events, live numbers, Stop / Cancel. */
export default function RecordingView() {
  const m = useRecording((s) => s.m);
  const notes = useRecording((s) => s.notes);
  const debugBuild = useRecording((s) => s.debugBuild);
  const builtRelease = useRecording((s) => s.builtRelease);
  const planned = useRecording((s) => s.plannedMs);
  const show = useProfilerUi((s) => s.showExplain);
  useLiveFeedPid(m.state === 'recording' ? m.pid : null);

  const preparing = m.state === 'preparing';
  const recording = m.state === 'recording' || m.state === 'stopping';
  const analyzing = m.state === 'analyzing';
  const pct = planned > 0 ? Math.min(100, (m.elapsedMs / planned) * 100) : null;
  const lost = m.lostEvents === null ? UI.recording.lostUnknown : m.lostEvents === 0 ? UI.recording.lostNone : UI.recording.lost(m.lostEvents);

  return (
    <div className="kp-scroll">
      <SectionCard>
        <div className="kp-recbar" role="status" aria-live="polite">
          <h2 className="kp-rec-title">
            {recording && <span className="kp-rec-dot kp-pulse" aria-hidden="true" />}
            <span dir="auto">{preparing ? UI.phase[m.step ?? 'checking'] : analyzing ? UI.phase.analyzing : m.state === 'stopping' ? UI.phase.stopping : `${UI.phase.recording} ${UI.recording.of(formatClock(m.elapsedMs), planned ? formatClock(planned) : '∞')}`}</span>
          </h2>
          <div className="kp-sub" dir="auto">{m.title}</div>
          {(recording || analyzing) && (
            <div className="kp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={analyzing ? (m.analyzePercent ?? undefined) : pct === null ? undefined : Math.round(pct)}>
              <span style={{ width: `${analyzing ? (m.analyzePercent ?? 15) : (pct ?? 0)}%` }} />
            </div>
          )}
          {preparing && <Skeleton rows={1} height={6} />}
          {recording && (
            <div className="kp-row kp-sub">
              <span>{lost} <ExplainPopover text={UI.explain.quality.what} onLearnMore={() => show(TOPICS.quality)} /></span>
              <span>{UI.recording.file(formatMB(m.fileBytes))}</span>
            </div>
          )}
          {recording && <p style={{ margin: 0 }}>{UI.recording.nowUse}</p>}
          {analyzing && <div className="kp-row"><span>{m.analyzePhase ?? UI.phase.analyzing}</span><Button size="sm" onClick={() => recorder.cancelAnalysis()}>{UI.recording.cancelAnalysis}</Button></div>}
          {(preparing || m.state === 'recording') && <div><Button onClick={() => void recorder.stop()}>{preparing ? UI.recording.cancel : UI.header.stop}</Button></div>}
        </div>
      </SectionCard>
      {builtRelease && preparing && <InlineAlert tone="info">{UI.recording.releaseNote}</InlineAlert>}
      {debugBuild && !builtRelease && <InlineAlert tone="warn" title={UI.recording.debugBuild} />}
      {notes.map((n) => <InlineAlert key={n} tone="warn">{n}</InlineAlert>)}
      {m.endedEarly === 'targetExited' && <InlineAlert tone="info">{UI.recording.targetExited}</InlineAlert>}
      {(m.endedEarly === 'duration' || m.endedEarly === 'fileSize') && analyzing && <InlineAlert tone="info">{UI.recording.limit}</InlineAlert>}
      {m.state === 'recording' && <LiveView compact />}
    </div>
  );
}
