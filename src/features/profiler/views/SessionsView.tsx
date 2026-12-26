import { useEffect, useState } from 'react';
import { Button } from '@/ui/Button';
import { useSetting } from '@/features/settings/api';
import { profilerHost } from '../host/client';
import { quotaSummary, sessionDate } from '../model/quota';
import { getPaths } from '../session/paths';
import { sessionsApi, useSessions } from '../store/sessionsStore';
import { useProfilerUi } from '../store/uiStore';
import { UI } from '../strings.ui';
import { formatClock, formatMB } from '../ui/kit/chartMath';
import { Badge, EmptyState, InlineAlert, SectionCard, Skeleton, Delayed } from '../ui/kit/kit';

export default function SessionsView() {
  const list = useSessions((s) => s.list);
  const loading = useSessions((s) => s.loading);
  const error = useSessions((s) => s.error);
  const selectedId = useSessions((s) => s.selected?.sessionId);
  const quotaMB = useSetting<number>('profiler.sessionQuotaMB');
  const [confirm, setConfirm] = useState<string | null>(null);
  const setView = useProfilerUi((s) => s.setView);
  useEffect(() => { void sessionsApi.refresh(profilerHost, getPaths); }, []);
  const quota = quotaSummary(list, quotaMB || 2048);

  return (
    <div className="kp-scroll">
      <div className="kp-row">
        <div className="kp-hero-text"><h2 className="kp-title">{UI.sessions.title}</h2><p className="kp-sub">{UI.sessions.quotaHelp}</p></div>
        <Button size="sm" onClick={() => void sessionsApi.refresh(profilerHost, getPaths)} loading={loading}>{UI.sessions.refresh}</Button>
      </div>
      <SectionCard title={UI.sessions.quota(formatMB(quota.usedBytes), formatMB(quota.quotaBytes))}>
        <div className="kp-quota" data-tone={quota.tone} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(quota.percent)} aria-label={quota.text}><span style={{ width: `${quota.percent}%` }} /></div>
        {quota.tone !== 'ok' && <p className="kp-sub">{UI.sessions.quotaNear}</p>}
      </SectionCard>
      {error && <InlineAlert tone="bad" title={error.message}>{error.hint}</InlineAlert>}
      {loading && list.length === 0 && <Delayed><Skeleton rows={4} height={20} /></Delayed>}
      {!loading && !error && list.length === 0 && <EmptyState icon="sessions" title={UI.sessions.empty} text={UI.start.noRecent} />}
      {list.length > 0 && (
        <SectionCard>
          <ul className="kp-list" aria-label={UI.sessions.title}>
            {list.map((s) => (
              <li key={s.sessionId} aria-current={s.sessionId === selectedId || undefined}>
                <div className="kp-list-main">
                  <div className="kp-list-title" dir="auto">{s.title}</div>
                  <div className="kp-sub">
                    {sessionDate(s.createdUtc)} · {formatClock(s.durationMs)} · {formatMB(s.fileBytes)} · {UI.sessions.states[s.state]}
                    {s.partial && <> · <Badge kind="warning">{UI.sessions.partial}</Badge></>}
                    {s.lostEvents ? <> · {UI.sessions.lost(s.lostEvents)}</> : null}
                  </div>
                </div>
                <Button size="sm" variant={s.sessionId === selectedId ? 'secondary' : 'default'} onClick={() => { useSessions.getState().select(s); setView('overview'); }}>{UI.sessions.open}</Button>
                {confirm === s.sessionId
                  ? <Button size="sm" variant="danger" onClick={() => { setConfirm(null); void sessionsApi.remove(profilerHost, getPaths, s.sessionId); }}>{UI.sessions.confirmDelete}</Button>
                  : <Button size="sm" variant="ghost" onClick={() => setConfirm(s.sessionId)}>{UI.sessions.delete}</Button>}
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
