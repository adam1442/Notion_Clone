import { useEffect } from 'react';
import { useTrust } from '@/features/trust/trustCore';
import { useSetting } from '@/features/settings/api';
import { Button } from '@/ui/Button';
import { profilerHost } from '../host/client';
import { useProfilerHost } from '../store/hostStore';
import { STRINGS } from '../strings';
import { envRows, statusTone } from './model';
import './profiler.css';

/** Errors are already published in the store by the client. */
const check = (): void => { void profilerHost.envCheck().catch(() => undefined); };

/** Placeholder of the profiler window (Agent 01): host status and environment check. Agent 07 builds the real shell. */
export default function ProfilerPanel() {
  const state = useProfilerHost();
  const trusted = useTrust((s) => s.trusted);
  const enabled = useSetting<boolean>('profiler.enabled');
  const hostPath = useSetting<string>('profiler.hostPath');

  useEffect(() => {
    profilerHost.setVisible(true);
    return () => profilerHost.setVisible(false);
  }, []);
  useEffect(() => { check(); }, [trusted, enabled, hostPath]);

  const busy = state.checking || state.status === 'starting';
  return (
    <div className="prof-root" aria-busy={busy}>
      <header className="prof-head">
        <div>
          <h2 className="prof-title">{STRINGS.heading}</h2>
          <p className="prof-sub">{STRINGS.intro}</p>
        </div>
        <span className="prof-pill" data-tone={statusTone(state.status)} role="status">{STRINGS.statusLabel[state.status]}</span>
      </header>

      {state.message && (
        <section className="prof-card prof-notice" data-tone={statusTone(state.status)} role="alert">
          <p className="prof-message">{state.message}</p>
          {state.hint && <p className="prof-sub">{state.hint}</p>}
        </section>
      )}

      <section className="prof-card" aria-label={STRINGS.env.title}>
        <h3 className="prof-card-title">{busy ? STRINGS.checking : STRINGS.env.title}</h3>
        <dl className="prof-rows">
          {envRows(state).map((r) => (
            <div key={r.id} className="prof-row">
              <span className="prof-dot" data-tone={r.tone} aria-hidden="true" />
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
        {state.env?.warnings.map((w) => <p key={w.code + w.message} className="prof-warning">{w.message} {w.hint}</p>)}
        {state.env && state.env.warnings.length === 0 && <p className="prof-sub">{STRINGS.env.allGood}</p>}
        <div className="prof-actions">
          <Button onClick={check} loading={busy}>{STRINGS.checkAgain}</Button>
          {state.status === 'failed' && <Button variant="secondary" onClick={() => void profilerHost.restart().then(check, () => undefined)}>{STRINGS.restart}</Button>}
        </div>
      </section>
      <p className="prof-sub">{STRINGS.comingSoon}</p>
    </div>
  );
}
