import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { profilerHost } from '../../host/client';
import { HeapQueries } from '../../host/heapQueries';
import type { Finding, InsightsResult } from '../../host/insightsQueries';
import { useOverlay } from '../../ide/overlayStore';
import { openSource, showFinding } from '../../ide/navigate';
import { articleFor, groupFindings } from '../../insights/insightsModel';
import { useLearn } from '../../learn/learnStore';
import { describeError, type FriendlyError } from '../../model/errors';
import { getPaths } from '../../session/paths';
import { useRecording } from '../../store/recordingStore';
import { useSessions } from '../../store/sessionsStore';
import { GUIDE } from '../../strings.guide';
import { Badge, Delayed, EmptyState, InlineAlert, SectionCard, Skeleton, StatusDot, type KpTone } from '../../ui/kit/kit';
import { useProfilerUi } from '../../store/uiStore';
import { useMode } from '../useMode';

const T = GUIDE.insights;

/** A calm, drawn check mark: the only "celebration". CSS turns the animation off with reduced motion. */
function AllGood() {
  return (
    <div className="kp-allgood" role="status">
      <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="25" /><path d="M17 29l8 8 15-17" /></svg>
      <b>{T.allGood}</b>
      <span className="kp-muted">{T.allGoodHint}</span>
    </div>
  );
}

function FindingCard({ f, tone, first }: { f: Finding; tone: KpTone; first: boolean }) {
  // Problems are open; so is the very first card when it is only a warning, so "Go to code" is never hidden.
  const [open, setOpen] = useState(tone === 'bad' || (first && tone === 'warn'));
  const [noCode, setNoCode] = useState(false);
  const loc = f.locations.find((l) => l.file || l.type);
  const goToCode = async (): Promise<void> => {
    if (loc) setNoCode(!(await openSource({ file: loc.file, line: loc.line, type: loc.type, member: loc.method })));
  };
  const asOverlay = { id: f.id, ruleId: f.ruleId, category: f.category, title: f.title, timeRange: f.timeRange } as Parameters<typeof showFinding>[0];
  return (
    <li className="kp-finding" data-tone={tone}>
      <button type="button" className="kp-finding-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <StatusDot tone={tone} />
        <span className="kp-finding-title" title={f.title}>{f.title}</span>
        {f.confidence !== 'measured' && <Badge kind={f.confidence} />}
      </button>
      {open && (
        <div className="kp-finding-body">
          <h4>{T.what}</h4><p>{f.whatHappened}</p>
          {tone !== 'ok' && <><h4>{T.why}</h4><p>{f.whyItMatters}</p><h4>{T.fix}</h4><p>{f.howToFix}</p></>}
          {f.codeBefore && <><h4>{T.before}</h4><pre className="kp-code-block" dir="ltr">{f.codeBefore}</pre></>}
          {f.codeAfter && <><h4>{T.after}</h4><pre className="kp-code-block" dir="ltr">{f.codeAfter}</pre></>}
          {f.evidence.length > 0 && (
            <><h4>{T.evidence}</h4>
              <table className="kp-evidence"><tbody>{f.evidence.map((e, i) => <tr key={i}><th scope="row">{e.metric}</th><td>{e.value}{e.unit ? ` ${e.unit}` : ''}</td></tr>)}</tbody></table></>
          )}
          {f.relatedIds.length > 0 && <p className="kp-muted">{T.related(f.relatedIds.length)}</p>}
          {noCode && <InlineAlert tone="info">{T.noCode}</InlineAlert>}
          <div className="kp-row">
            {loc && <Button size="sm" variant="primary" onClick={() => void goToCode()}>{T.goToCode}</Button>}
            {f.relatedView && <Button size="sm" onClick={() => showFinding(asOverlay, f.relatedView?.view)}>{T.showEvidence}</Button>}
            <Button size="sm" variant="ghost" onClick={() => useLearn.getState().show(articleFor(f.learnMoreKey))}>{T.learn}</Button>
            {tone !== 'ok' && <Button size="sm" variant="ghost" onClick={() => useOverlay.getState().setIgnored([...useOverlay.getState().ignored, f.ruleId])}>{T.ignore}</Button>}
          </div>
        </div>
      )}
    </li>
  );
}

export default function InsightsView() {
  const session = useSessions((s) => s.selected);
  const ignored = useOverlay((s) => s.ignored);
  const mode = useMode();
  const [result, setResult] = useState<InsightsResult | null>(null);
  const [hasSnapshot, setHasSnapshot] = useState(true);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!session) return;
    let dead = false;
    setResult(null); setError(null);
    void (async () => {
      try {
        const ref = { sessionId: session.sessionId, ...(await getPaths()) };
        // Leak rules need a heap analysis: use the newest snapshot of this session when there is one.
        const snaps = await new HeapQueries(profilerHost, ref).list().catch(() => []);
        const snapshotId = snaps.filter((s) => s.sessionId === session.sessionId).sort((a, b) => b.takenUtc.localeCompare(a.takenUtc))[0]?.snapshotId;
        const ctx = useRecording.getState().context;
        const r = await profilerHost.request('insights.list', { ...ref, level: mode === 'advanced' ? 'advanced' : 'beginner', suppressed: ignored, snapshotId, userModules: ctx?.userModules, outputDirs: ctx?.outputDirs }, { timeoutMs: 120_000 });
        if (dead) return;
        setHasSnapshot(!!snapshotId);
        setResult(r);
      } catch (e) {
        if (!dead && (e as { code?: string }).code !== 'E_CANCELLED') setError(describeError(e));
      }
    })();
    return () => { dead = true; };
  }, [session, mode, ignored, attempt]);

  const groups = useMemo(() => groupFindings(result?.findings ?? []), [result]);

  if (!session) return <EmptyState title={T.title} text={T.empty} action={<Button variant="primary" onClick={() => useProfilerUi.getState().setView('overview')}>{T.emptyAction}</Button>} />;
  if (error) return <div className="kp-scroll"><InlineAlert tone="bad" title={error.message} actions={<Button size="sm" onClick={() => setAttempt((a) => a + 1)}>{T.retry}</Button>}>{error.hint}</InlineAlert></div>;
  if (!result) return <div className="kp-scroll"><p className="kp-muted" role="status">{T.loading}</p><Delayed><Skeleton rows={6} height={28} /></Delayed></div>;

  const sections = [[T.problems, groups.problems, 'bad'], [T.warnings, groups.warnings, 'warn'], [T.healthy, groups.healthy, 'ok']] as const;
  return (
    <div className="kp-scroll">
      {result.meta.lostEvents > 0 && <InlineAlert tone="warn">{T.lost(result.meta.lostEvents)}</InlineAlert>}
      {!hasSnapshot && <InlineAlert tone="info">{T.needSnapshot}</InlineAlert>}
      {groups.problems.length === 0 && groups.warnings.length === 0 && result.meta.lostEvents === 0 && groups.healthy.length > 0 && <AllGood />}
      {sections.map(([title, list, tone]) => list.length > 0 && (
        <SectionCard key={title} title={`${title} (${list.length})`}>
          <ul className="kp-findings">{list.map((f) => <FindingCard key={f.id} f={f} tone={tone} first={f === list[0]} />)}</ul>
        </SectionCard>
      ))}
      {result.notEvaluated.length > 0 && (
        <details className="kp-muted"><summary>{T.notEvaluated(result.notEvaluated.length)}</summary>
          <ul>{result.notEvaluated.map((n) => <li key={n.ruleId}>{n.reason}</li>)}</ul>
        </details>
      )}
      {ignored.length > 0 && <div><Button size="sm" variant="ghost" onClick={() => useOverlay.getState().setIgnored([])}>{T.showIgnored(ignored.length)}</Button></div>}
    </div>
  );
}
