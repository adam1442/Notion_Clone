import { lazy, Suspense, useEffect, type KeyboardEvent } from 'react';
import { Button } from '@/ui/Button';
import { useSetting } from '@/features/settings/api';
import { useTrust } from '@/features/trust/trustCore';
import { useWorkspace } from '@/state/workspace.store';
import { profilerHost } from '../host/client';
import { ACTION_LABEL, describeError, hostProblem, type FixAction } from '../model/errors';
import { canStart, isBusy } from '../model/recordingMachine';
import { getPaths } from '../session/paths';
import { profileTarget, recorder } from '../session/service';
import { useProfilerHost } from '../store/hostStore';
import { useRecording } from '../store/recordingStore';
import { sessionsApi, useSessions } from '../store/sessionsStore';
import { loadPrefs, railFor, useProfilerUi, useTimeRange, type ViewId } from '../store/uiStore';
import { STRINGS } from '../strings';
import { UI } from '../strings.ui';
import { InlineAlert, KpIcon, Segmented, Skeleton, type KpIconName } from '../ui/kit/kit';
import { Illustration } from '../ui/kit/illustrations';
import { ensureOverlayFeed } from '../ide/overlayFeed';
import { runFix, useHostLog } from './fixActions';
import MasterTimeline from './MasterTimeline';
import { TargetPicker, useTargets } from './TargetPicker';
import { useMode } from './useMode';
import './profiler.css';

const OverviewView = lazy(() => import('./OverviewView'));
const LiveView = lazy(() => import('./LiveView'));
const SessionsView = lazy(() => import('./SessionsView'));
const RecordingView = lazy(() => import('./RecordingView'));
const PlaceholderView = lazy(() => import('./PlaceholderView'));
const CpuView = lazy(() => import('./cpu/CpuView'));
const ThreadsView = lazy(() => import('./cpu/ThreadsView'));
const MemoryView = lazy(() => import('./memory/MemoryView'));
const GcView = lazy(() => import('./gc/GcView'));
const EventsView = lazy(() => import('./events/EventsView'));
const FreezesView = lazy(() => import('./freezes/FreezesView'));

const RAIL_ICON: Record<ViewId, KpIconName> = { overview: 'overview', live: 'live', cpu: 'cpu', memory: 'memory', gc: 'gc', events: 'events', threads: 'threads', freezes: 'freezes', insights: 'insights', sessions: 'sessions' };

function FixButtons({ actions, primary }: { actions: FixAction[]; primary?: boolean }) {
  return <>{actions.filter((a) => a !== 'none').map((a, i) => <Button key={a} size="sm" variant={primary && i === 0 ? 'primary' : 'default'} onClick={() => void runFix(a)}>{ACTION_LABEL[a]}</Button>)}</>;
}

/** Plain card for "folder not trusted" and "host missing / failed": no host is started for the first, and neither is a dead end. */
function ProblemCard({ title, text, actions, tone }: { title: string; text: string; actions: FixAction[]; tone: 'warn' | 'bad' }) {
  const log = useHostLog((s) => s.lines);
  const how = useHostLog((s) => s.howOpen);
  return (
    <div className="kp-center">
      <InlineAlert tone={tone} title={title} actions={<>
        <FixButtons actions={actions} primary />
        {actions.includes('locateHost') && <Button size="sm" variant="ghost" onClick={() => useHostLog.setState({ howOpen: !how })}>{UI.missing.how}</Button>}
      </>}>{text}</InlineAlert>
      {how && <InlineAlert tone="info">{UI.missing.howText}</InlineAlert>}
      {log && <section aria-label={UI.missing.logTitle}><pre className="kp-log" dir="auto">{log.length ? log.join('\n') : UI.missing.logEmpty}</pre></section>}
    </div>
  );
}

function ExplainDrawer() {
  const topic = useProfilerUi((s) => s.explain);
  return (
    <aside className="kp-drawer" aria-label={UI.explain.title}>
      <h3>{UI.explain.title}</h3>
      {!topic ? <p className="kp-muted">{UI.explain.nothing}</p> : (
        <>
          <p><strong>{topic.title}</strong></p>
          {topic.illustration && <Illustration id={topic.illustration} />}
          <div><h4>{UI.explain.what}</h4><p>{topic.what}</p></div>
          {topic.why && <div><h4>{UI.explain.why}</h4><p>{topic.why}</p></div>}
          {topic.fix && <div><h4>{UI.explain.fix}</h4><p>{topic.fix}</p></div>}
        </>
      )}
    </aside>
  );
}

function RecordButton() {
  const state = useRecording((s) => s.m.state);
  const { target } = useTargets();
  const recording = state === 'recording';
  const busy = isBusy(state);
  const onClick = (): void => {
    if (state === 'analyzing') recorder.cancelAnalysis();
    else if (busy) void recorder.stop();
    else if (target) void profileTarget(target);
  };
  return (
    <Button
      variant={busy ? 'default' : 'primary'} className="kp-rec-btn" data-recording={busy} onClick={onClick} disabled={!busy && !target}
      aria-label={recording ? UI.header.stop : state === 'analyzing' ? UI.recording.cancelAnalysis : busy ? UI.recording.cancel : UI.header.record}
      data-tooltip={!busy && !target ? UI.start.noTarget : undefined}
    >
      {busy ? <KpIcon name="stop" size={14} /> : <span className="kp-rec-dot" aria-hidden="true" />}
      {recording ? UI.header.stop : state === 'analyzing' ? UI.recording.cancel : busy ? UI.recording.cancel : UI.header.record}
    </Button>
  );
}

function Failure() {
  const failure = useRecording((s) => s.m.failure);
  const state = useRecording((s) => s.m.state);
  if (state !== 'failed' || !failure) return null;
  return (
    <div style={{ padding: '12px 16px 0' }}>
      <InlineAlert tone="bad" title={failure.message || UI.phase.failed} live actions={<>
        <FixButtons actions={failureActions(failure.code)} primary />
        <Button size="sm" variant="ghost" onClick={() => recorder.reset()}>{UI.recording.cancel}</Button>
      </>}>{failure.hint}</InlineAlert>
    </div>
  );
}

const failureActions = (code: string): FixAction[] => describeError({ code }).actions;

export default function ProfilerPanel() {
  const trusted = useTrust((s) => s.trusted);
  const enabled = useSetting<boolean>('profiler.enabled');
  const hostPath = useSetting<string>('profiler.hostPath');
  const hostStatus = useProfilerHost((s) => s.status);
  const checking = useProfilerHost((s) => s.checking || s.status === 'starting');
  const hostMessage = useProfilerHost((s) => s.message);
  const hostHint = useProfilerHost((s) => s.hint);
  const root = useWorkspace((s) => s.root);
  const recState = useRecording((s) => s.m.state);
  const view = useProfilerUi((s) => s.view);
  const setView = useProfilerUi((s) => s.setView);
  const setMode = useProfilerUi((s) => s.setMode);
  const explainOpen = useProfilerUi((s) => s.explainOpen);
  const toggleExplain = useProfilerUi((s) => s.toggleExplain);
  const hasSession = useSessions((s) => s.selected !== null);
  const mode = useMode();
  const rail = railFor(mode);
  const current: ViewId = rail.some((r) => r.id === view) ? view : 'overview';

  useEffect(() => { profilerHost.setVisible(true); return () => profilerHost.setVisible(false); }, []);
  useEffect(() => { loadPrefs(root); }, [root]);
  useEffect(() => { ensureOverlayFeed(); }, []);
  // Untrusted workspaces never start the host; otherwise it starts now (on demand) and idle-stops when this window is hidden.
  useEffect(() => {
    if (!trusted || enabled === false) return;
    void profilerHost.envCheck().then(() => sessionsApi.refresh(profilerHost, getPaths)).catch(() => undefined);
  }, [trusted, enabled, hostPath, root]);

  const problem = !trusted ? hostProblem('untrusted') : hostProblem(enabled === false ? 'disabled' : hostStatus);
  const showHostMessage = problem && hostMessage && hostStatus !== 'untrusted';

  const onKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement;
    if (e.key === 'Escape') { useTimeRange.getState().clear(); return; }
    if (el.closest('input,textarea,select,[contenteditable]') || e.ctrlKey || e.altKey || e.metaKey) return;
    const hit = rail.find((r) => r.key === e.key);
    if (hit) { setView(hit.id); return; }
    if (e.key === 'r' || e.key === 'R') {
      const st = useRecording.getState().m.state;
      if (st === 'recording') void recorder.stop();
    }
  };

  const busy = !canStart(recState) && recState !== 'ready';
  const showRecording = busy && current !== 'sessions';

  return (
    <div className="kp-root" aria-busy={checking} onKeyDown={onKey}>
      <header className="kp-head">
        <TargetPicker disabled={busy} />
        {trusted && !problem && <RecordButton />}
        <span className="kp-head-grow" role="status" aria-live="polite">{checking ? <span className="kp-muted">{STRINGS.checking}</span> : null}</span>
        <Segmented label={UI.header.mode} size="sm" value={mode} onChange={setMode} options={[{ value: 'simple', label: UI.header.simple }, { value: 'advanced', label: UI.header.advanced }]} />
        <Button size="sm" variant="ghost" onClick={toggleExplain} aria-pressed={explainOpen} aria-label={explainOpen ? UI.header.hideExplain : UI.header.explain} data-tooltip={explainOpen ? UI.header.hideExplain : UI.header.explain}><KpIcon name="panel" size={14} /></Button>
      </header>
      <Failure />
      <div className="kp-body" data-explain={explainOpen ? 'on' : 'off'}>
        <nav className="kp-rail" aria-label={STRINGS.title}>
          {rail.map((r) => (
            <button key={r.id} type="button" className="kp-rail-btn" aria-current={r.id === current ? 'page' : undefined} onClick={() => setView(r.id)} title={`${UI.rail[r.id]} (${r.key})`}>
              <KpIcon name={RAIL_ICON[r.id]} size={15} /><span className="kp-rail-label">{UI.rail[r.id]}</span>
            </button>
          ))}
        </nav>
        <main className="kp-main">
          {problem ? (
            <div className="kp-scroll">
              <ProblemCard title={problem.title} text={showHostMessage ? `${hostMessage}${hostHint ? ` ${hostHint}` : ''}` : problem.text} actions={problem.actions} tone={hostStatus === 'untrusted' || !trusted ? 'warn' : 'bad'} />
            </div>
          ) : (
            <>
              {hasSession && current !== 'live' && current !== 'sessions' && !showRecording && <MasterTimeline />}
              <Suspense fallback={<div className="kp-scroll"><Skeleton rows={4} height={18} /></div>}>
                {showRecording ? <RecordingView />
                  : current === 'overview' ? <OverviewView />
                  : current === 'live' ? <LiveView />
                  : current === 'sessions' ? <SessionsView />
                  : current === 'cpu' ? <CpuView />
                  : current === 'threads' ? <ThreadsView />
                  : current === 'memory' ? <MemoryView />
                  : current === 'gc' ? <GcView />
                  : current === 'events' ? <EventsView />
                  : current === 'freezes' ? <FreezesView />
                  : <PlaceholderView id={current} />}
              </Suspense>
            </>
          )}
        </main>
        {explainOpen && <ExplainDrawer />}
      </div>
    </div>
  );
}
