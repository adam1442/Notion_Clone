import { useLayout } from '@/state/layout.store';
import { useProfilerStatus } from './statusStore';

const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** Status bar: hidden while idle; recording ⇒ red dot, elapsed time and a warning when events were lost; click opens the Profiler. */
export function ProfilerStatusWidget() {
  const phase = useProfilerStatus((s) => s.phase);
  const elapsed = useProfilerStatus((s) => s.elapsedMs);
  const lost = useProfilerStatus((s) => s.lostEvents);
  if (phase === 'idle') return null;
  const text = phase === 'recording' || phase === 'stopping' ? `Recording ${clock(elapsed)}` : phase === 'analyzing' ? 'Analyzing…' : 'Profiler: getting ready…';
  const warn = lost !== null && lost > 0 && (phase === 'recording' || phase === 'stopping');
  return (
    <button type="button" className="widget" data-tooltip="Open the Profiler" aria-label={`${text}${warn ? `. ${lost} events lost` : ''}. Open the Profiler`} onClick={() => useLayout.getState().showToolWindow('profiler')} style={{ gap: 6 }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: phase === 'recording' ? '#f47c71' : 'currentColor', display: 'inline-block', opacity: phase === 'analyzing' ? 0.6 : 1 }} />
      <span className="widget-label" style={{ fontVariantNumeric: 'tabular-nums' }}>{text}</span>
      {warn && <span role="img" aria-label={`${lost} events lost`} title={`${lost} events lost`}>⚠</span>}
    </button>
  );
}
