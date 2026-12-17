import { useEffect, useState } from 'react';
import { StatusText } from '@/shell/StatusBar';
import { useLayout } from '@/state/layout.store';
import { UiIcon } from '@/ui/icons/UiIcon';
import { useBuild } from '../build/buildStore';
import { useProblemCounts } from './useProblems';
import '../dotnet/tools.css';

/** `⛔ 2  ⚠ 5` counters (LSP + build). Click opens the Problems window. */
export function ProblemCountsWidget() {
  const { errors, warnings } = useProblemCounts();
  return (
    <StatusText tooltip={`${errors} error(s), ${warnings} warning(s) — open Problems`} onClick={() => useLayout.getState().showToolWindow('problems')}>
      <UiIcon name="error" size={13} className="kc-sev-error" /> {errors} &nbsp;
      <UiIcon name="warning" size={13} className="kc-sev-warning" /> {warnings}
    </StatusText>
  );
}

/** “Building… 12 s” while a build runs; nothing otherwise. */
export function BuildStatusWidget() {
  const status = useBuild((s) => s.status);
  const startedAt = useBuild((s) => s.startedAt);
  const title = useBuild((s) => s.title);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (status !== 'running') return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [status]);
  if (status !== 'running' || !startedAt) return null;
  return (
    <StatusText tooltip={`${title} — click to show the Build window`} onClick={() => useLayout.getState().showToolWindow('build')}>
      <span className="dot" style={{ background: 'var(--ok)' }} /> Building… {Math.max(0, Math.round((now - startedAt) / 1000))} s
    </StatusText>
  );
}
