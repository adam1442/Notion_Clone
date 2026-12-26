import { executeAction } from '@/actions/registry';
import { useLayout } from '@/state/layout.store';
import { publishGauge, useProfilerGauge, useProfilerStatus } from './statusStore';

const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const bar: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', borderBottom: '1px solid var(--border)', background: 'var(--accent-soft)', color: 'var(--text)', fontSize: 'var(--fs-small)' };
const link: React.CSSProperties = { background: 'none', border: 0, padding: 0, color: 'var(--accent)', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' };

/** Run window: compact banner while the profiler records the app (Stop · Open Profiler) and a link to the result afterwards. */
export function ProfilerRunBanner() {
  const phase = useProfilerStatus((s) => s.phase);
  const elapsed = useProfilerStatus((s) => s.elapsedMs);
  const finished = useProfilerGauge((g) => g.finished);
  const open = (): void => useLayout.getState().showToolWindow('profiler');
  if (phase === 'recording' || phase === 'stopping' || phase === 'preparing') {
    return (
      <div className="kc-profiling-banner" role="status" style={bar}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--error)', display: 'inline-block' }} />
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{phase === 'preparing' ? 'Profiler: getting ready…' : `Recording ${clock(elapsed)}`}</span>
        <button type="button" style={link} disabled={phase === 'stopping'} onClick={() => void executeAction('profiler.stop')}>Stop</button>
        <span aria-hidden="true">·</span>
        <button type="button" style={link} onClick={open}>Open Profiler</button>
      </div>
    );
  }
  if (phase === 'analyzing') return <div className="kc-profiling-banner" role="status" style={bar}>Profiler: analyzing the recording… <button type="button" style={link} onClick={open}>Open Profiler</button></div>;
  if (!finished) return null;
  return (
    <div className="kc-profiling-banner" role="status" style={bar}>
      <span>Recording saved.</span>
      <button type="button" style={link} onClick={open}>Open the results</button>
      <span style={{ flex: 1 }} />
      <button type="button" style={link} aria-label="Dismiss" onClick={() => publishGauge({ finished: false })}>Dismiss</button>
    </div>
  );
}
