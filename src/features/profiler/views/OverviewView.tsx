import { useEffect, useMemo, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { Button } from '@/ui/Button';
import { profilerHost } from '../host/client';
import type { Series, Session } from '../host/protocol';
import { describeError, type FriendlyError } from '../model/errors';
import { loadOverviewData, buildOverview, type OverviewData } from '../model/overview';
import { useOverlay } from '../ide/overlayStore';
import { LIMITS, PRESETS, type PresetId } from '../model/presets';
import { TOPICS } from '../model/topics';
import { sessionDate } from '../model/quota';
import { getPaths } from '../session/paths';
import { profileTarget } from '../session/service';
import { useRecording } from '../store/recordingStore';
import { useSessions } from '../store/sessionsStore';
import { useTimeline } from '../store/timelineStore';
import { useProfilerUi, type ViewId } from '../store/uiStore';
import { UI } from '../strings.ui';
import { GUIDE } from '../strings.guide';
import { TipBar } from '../onboarding/TipBar';
import { ArraySource, formatClock, formatMB } from '../ui/kit/chartMath';
import { Sparkline } from '../ui/kit/charts';
import { Badge, Delayed, ExplainPopover, InlineAlert, KpIcon, MetricCard, ScoreRing, SectionCard, Segmented, Skeleton, StatusDot } from '../ui/kit/kit';
import { useTargets } from './TargetPicker';
import { useMode } from './useMode';

const TONE_LABEL = { healthy: UI.overview.healthy, attention: UI.overview.attention, problems: UI.overview.problemsFound, unknown: UI.overview.noScore } as const;

/** Text with `code` spans (backticks mark code names in finding texts). */
function Rich({ text }: { text: string }) {
  return <>{text.split('`').map((p, i) => (i % 2 ? <code key={i} className="kp-code" dir="auto">{p}</code> : <span key={i}>{p}</span>))}</>;
}

function StartScreen() {
  const mode = useMode();
  const preset = useProfilerUi((s) => s.preset);
  const options = useProfilerUi((s) => s.options);
  const configuration = useProfilerUi((s) => s.configuration);
  const ui = useProfilerUi.getState;
  const list = useSessions((s) => s.list);
  const select = useSessions((s) => s.select);
  const recState = useRecording((s) => s.m.state);
  const { target } = useTargets();
  const busy = recState === 'preparing' || recState === 'recording' || recState === 'stopping' || recState === 'analyzing';
  const set = useProfilerUi((s) => s.setOptions);
  const [goal, setGoal] = useState<string | null>(null);
  return (
    <div className="kp-center">
      <div>
        <h2 className="kp-title">{UI.start.title}</h2>
        <p className="kp-sub">{UI.start.sub}</p>
      </div>
      {mode === 'advanced' ? (
        <div className="kp-presets" role="radiogroup" aria-label={UI.header.preset}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={p.id === preset} className="kp-preset" onClick={() => ui().setPreset(p.id as PresetId)}>
              <b>{UI.presets[p.id].label}</b><span>{UI.presets[p.id].hint}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="kp-presets" role="radiogroup" aria-label={UI.start.title}>
          <button type="button" role="radio" aria-checked={goal === null && preset === 'find'} className="kp-preset" onClick={() => { setGoal(null); ui().setPreset('find'); }}>
            <KpIcon name="insights" size={18} /><b>{UI.presets.find.label}</b><span>{UI.presets.find.hint}</span>
          </button>
          {GUIDE.goals.map((g) => (
            <button key={g.id} type="button" role="radio" aria-checked={goal === g.id && preset === g.preset} className="kp-preset" onClick={() => { setGoal(g.id); ui().setPreset(g.preset); if (g.id === 'freezes') set({ includeFreezes: true }); }}>
              <KpIcon name={g.icon} size={18} /><b>{g.label}</b><span>{g.hint}</span>
            </button>
          ))}
        </div>
      )}
      {configuration === 'Debug' && (
        <InlineAlert tone="warn" title={GUIDE.release.title} actions={<Button size="sm" onClick={() => ui().setConfiguration('Release')}>{GUIDE.release.use}</Button>}>{GUIDE.release.text}</InlineAlert>
      )}
      {mode === 'advanced' && (
        <SectionCard title="Recording options">
          <div className="kp-form">
            <label className="kp-field">{UI.header.duration} (s)
              <input type="number" className="input" min={LIMITS.durationSeconds.min} max={LIMITS.durationSeconds.max} value={options.durationSeconds} onChange={(e) => set({ durationSeconds: Number(e.target.value) })} />
            </label>
            <label className="kp-field">{UI.header.buffer} (MB)
              <input type="number" className="input" min={LIMITS.bufferMB.min} max={LIMITS.bufferMB.max} step={16} value={options.bufferMB} onChange={(e) => set({ bufferMB: Number(e.target.value) })} />
            </label>
            <label className="kp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={options.includeFreezes} onChange={(e) => set({ includeFreezes: e.target.checked })} /> {UI.header.freezes}
            </label>
            <div className="kp-field">{UI.header.build}
              <Segmented label={UI.header.build} size="sm" value={configuration} onChange={(c) => ui().setConfiguration(c)} options={[{ value: 'Release', label: 'Release' }, { value: 'Debug', label: 'Debug' }]} />
            </div>
          </div>
        </SectionCard>
      )}
      <div className="kp-row">
        <Button variant="primary" size="lg" disabled={!target || busy} onClick={() => target && void profileTarget(target)}><span className="kp-rec-dot" aria-hidden="true" /> {UI.start.start}</Button>
        {!target && <span className="kp-muted">{UI.start.noTarget}</span>}
        <Button variant="ghost" onClick={() => void executeAction('profiler.playground')}>{GUIDE.welcome.playground}</Button>
      </div>
      <TipBar />
      <SectionCard title={UI.start.recent}>
        {list.length === 0 ? <p className="kp-muted" style={{ margin: 0 }}>{UI.start.noRecent}</p> : (
          <ul className="kp-list">
            {list.slice(0, 5).map((s) => (
              <li key={s.sessionId}>
                <div className="kp-list-main"><div className="kp-list-title" dir="auto">{s.title}</div><div className="kp-sub">{sessionDate(s.createdUtc)} · {formatClock(s.durationMs)}</div></div>
                <Button size="sm" onClick={() => { select(s); ui().setView('overview'); }}>{UI.sessions.open}</Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

/** A Debug recording: one click rebuilds the project in Release (the recorder builds before it launches) and records again. */
function DebugBanner() {
  const { target } = useTargets();
  const project = target?.kind === 'project' ? target : null;
  return (
    <InlineAlert tone="warn" title={UI.recording.debugBuild} actions={project && <Button size="sm" onClick={() => { useProfilerUi.getState().setConfiguration('Release'); void profileTarget(project); }}>{GUIDE.release.again}</Button>}>
      {project ? GUIDE.release.text : GUIDE.release.noProject}
    </InlineAlert>
  );
}

function SessionOverview({ session }: { session: Session }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const setView = useProfilerUi((s) => s.setView);
  const showExplain = useProfilerUi((s) => s.showExplain);
  const mode = useMode();
  const ignored = useOverlay((s) => s.ignored);
  const select = useSessions((s) => s.select);

  useEffect(() => {
    let dead = false;
    setData(null); setError(null);
    void (async () => {
      try {
        const ctx = useRecording.getState().context;
        const ref = { sessionId: session.sessionId, ...(await getPaths()) };
        const d = await loadOverviewData(profilerHost, session, ref, { userModules: ctx?.userModules ?? null, outputDirs: ctx?.outputDirs ?? null, level: mode === 'advanced' ? 'advanced' : 'beginner', suppressed: ignored });
        if (dead) return;
        setData(d);
        useTimeline.getState().set(session.sessionId, d.series, d.markers, session.durationMs);
      } catch (e) {
        if (!dead && (e as { code?: string }).code !== 'E_CANCELLED') setError(describeError(e));
      }
    })();
    return () => { dead = true; };
  }, [session, attempt, mode, ignored]);

  const model = useMemo(() => (data ? buildOverview(data) : null), [data]);
  const sources = useMemo(() => {
    const m = new Map<string, ArraySource>();
    for (const s of (data?.series ?? []) as Series[]) m.set(s.id, new ArraySource(s.t, [s.v]));
    return m;
  }, [data]);

  const header = (
    <div className="kp-row">
      <div className="kp-hero-text"><h2 className="kp-title" dir="auto">{session.title}</h2><p className="kp-sub">{UI.overview.targetLine(session.target.name, session.target.configuration, session.target.runtimeVersion ?? '.NET')}</p></div>
      <Button size="sm" onClick={() => select(null)}>{UI.start.start}…</Button>
    </div>
  );

  if (error) return <div className="kp-scroll">{header}<InlineAlert tone="bad" title={error.message} actions={<Button size="sm" onClick={() => setAttempt((a) => a + 1)}>Try again</Button>}>{error.hint}</InlineAlert></div>;
  if (!model || !data) return <div className="kp-scroll">{header}<Delayed><Skeleton rows={5} height={18} /></Delayed><p className="kp-muted" role="status">{UI.phase.analyzing}</p></div>;

  const q = model.quality;
  const h = model.health;
  return (
    <div className="kp-scroll">
      {header}
      {session.target.configuration === 'debug' && <DebugBanner />}
      {data.failed.length > 0 && <InlineAlert tone="info">{UI.overview.partialData}</InlineAlert>}
      <SectionCard>
        <div className="kp-hero">
          <ScoreRing score={h.score} label={TONE_LABEL[h.label]} />
          <div className="kp-hero-text">
            <h3 className="kp-hero-title">{h.score === null ? UI.overview.noScore : `${UI.overview.health} ${UI.overview.healthOf(h.score)} · ${TONE_LABEL[h.label]}`}</h3>
            <p className="kp-sub">{UI.overview.counts(h.problems, h.warnings, h.healthy)}</p>
            <p className="kp-sub">{UI.overview.formulaNote}</p>
          </div>
          <dl className="kp-row" style={{ margin: 0 }}>
            <div><dt className="kp-sub">{UI.overview.duration}</dt><dd style={{ margin: 0, fontWeight: 600 }}>{formatClock(model.durationMs)}</dd></div>
            <div>
              <dt className="kp-sub">{UI.overview.quality} <ExplainPopover text={UI.explain.quality.what} onLearnMore={() => showExplain(TOPICS.quality)} /></dt>
              <dd style={{ margin: 0 }}><Badge kind={q.kind === 'good' ? 'ok' : q.kind === 'unknown' ? 'estimated' : 'warning'} title={q.hint}>{q.label}</Badge></dd>
            </div>
          </dl>
        </div>
      </SectionCard>
      {q.kind !== 'good' && q.hint && <InlineAlert tone="warn">{q.hint}</InlineAlert>}

      <div className="kp-grid">
        {model.cards.map((c) => (
          <MetricCard
            key={c.id} label={c.label} value={c.value} tone={c.tone} help={c.help} note={c.note}
            spark={c.spark && sources.get(c.spark) ? <Sparkline source={sources.get(c.spark)!} color={c.spark === 'exceptions' ? '--prof-exc' : c.spark === 'cpu' ? '--prof-cpu' : '--prof-alloc'} label={`${c.label} over time`} /> : undefined}
            onClick={c.view ? () => setView(c.view as ViewId) : undefined} summary={`${c.label}: ${c.value}`}
          />
        ))}
      </div>

      <SectionCard title={UI.overview.topThree} actions={<Button size="sm" variant="primary" data-open-insights onClick={() => setView('insights')}>{GUIDE.insights.title}</Button>}>
        {model.look.length === 0 ? (
          <InlineAlert tone="ok">{UI.overview.nothingToLook}</InlineAlert>
        ) : (
          <ul className="kp-look">
            {model.look.map((l) => (
              <li key={l.id}>
                <StatusDot tone={l.tone} />
                <div className="kp-look-main">
                  <div className="kp-look-title"><Rich text={l.title} /> {l.id === 'freeze' || l.id === 'janky' ? <Badge kind="suspected" /> : l.id === 'alloc' ? <Badge kind="estimated" /> : null}</div>
                  {l.detail && <div className="kp-look-detail"><Rich text={l.detail} />{l.where && <> · <span dir="auto">{l.where}</span></>}</div>}
                </div>
                <Button size="sm" variant="ghost" onClick={() => setView(l.view)} aria-label={`Open ${l.view}`}><KpIcon name="chevron" size={14} /></Button>
              </li>
            ))}
          </ul>
        )}
        {h.items.filter((i) => i.tone === 'ok').length > 0 && (
          <ul className="kp-look" style={{ marginTop: 8 }}>
            {model.cards.filter((c) => c.note).map((c) => <li key={c.id}><StatusDot tone="ok" /><div className="kp-look-main">{c.note}</div></li>)}
          </ul>
        )}
      </SectionCard>
      <p className="kp-sub">{formatMB(session.fileBytes)} · {UI.overview.hotWhy}</p>
    </div>
  );
}

export default function OverviewView() {
  const selected = useSessions((s) => s.selected);
  if (!selected) return <div className="kp-scroll"><StartScreen /></div>;
  return <SessionOverview key={selected.sessionId} session={selected} />;
}

