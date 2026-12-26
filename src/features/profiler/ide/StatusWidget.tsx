import { useLayout } from '@/state/layout.store';
import { useSetting } from '@/features/settings/api';
import { useProfilerGauge, useProfilerStatus } from './statusStore';
import { useOverlay } from './overlayStore';
import { setSetting } from '@/features/settings/api';

const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** Status bar: hidden while idle; recording ⇒ red dot, elapsed time and a warning when events were lost; click opens the Profiler. */
export function ProfilerStatusWidget() {
  const phase = useProfilerStatus((s) => s.phase);
  const elapsed = useProfilerStatus((s) => s.elapsedMs);
  const lost = useProfilerStatus((s) => s.lostEvents);
  const g = useProfilerGauge();
  const showGauge = useSetting<boolean>('profiler.statusBar.gauge') !== false;
  if (phase === 'idle') {
    if (!g.live || !showGauge || (g.cpu === null && g.mb === null)) return null;
    const label = `${g.cpu !== null ? `CPU ${g.cpu} %` : ''}${g.cpu !== null && g.mb !== null ? ' · ' : ''}${g.mb !== null ? `${g.mb} MB` : ''}`;
    return (
      <button type="button" className="widget" data-tooltip="Live CPU usage and memory of your app (measured by the .NET runtime). Click to open the Live page." aria-label={`Profiler live: ${label}. Open the Live page`} onClick={() => { useLayout.getState().showToolWindow('profiler'); void import('../store/uiStore').then((m) => m.useProfilerUi.getState().setView('live')); }}>
        <span className="widget-label" style={{ fontVariantNumeric: 'tabular-nums' }}>{label}</span>
      </button>
    );
  }
  const text = phase === 'recording' || phase === 'stopping' ? `Recording ${clock(elapsed)}` : phase === 'analyzing' ? 'Analyzing…' : 'Profiler: getting ready…';
  const warn = lost !== null && lost > 0 && (phase === 'recording' || phase === 'stopping');
  return (
    <button type="button" className="widget" data-tooltip="Open the Profiler" aria-label={`${text}${warn ? `. ${lost} events lost` : ''}. Open the Profiler`} onClick={() => useLayout.getState().showToolWindow('profiler')} style={{ gap: 6 }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: phase === 'recording' ? 'var(--error)' : 'currentColor', display: 'inline-block', opacity: phase === 'analyzing' ? 0.6 : 1 }} />
      <span className="widget-label" style={{ fontVariantNumeric: 'tabular-nums' }}>{text}</span>
      {warn && <span role="img" aria-label={`${lost} events lost`} title={`${lost} events lost`}>⚠</span>}
    </button>
  );
}

/** Status bar chip: shown while recording results are drawn in the editor; click toggles the overlay. */
export function ProfilerLensChip() {
  const has = useOverlay((o) => o.data !== null);
  const on = useSetting<boolean>('profiler.editor.overlay') !== false;
  if (!has) return null;
  return (
    <button type="button" className="widget" aria-pressed={on} data-tooltip={on ? 'Profiler results are shown in the editor. Click to hide them.' : 'Click to show Profiler results in the editor.'} onClick={() => void setSetting('profiler.editor.overlay', !on)}>
      <span className="widget-label" style={{ opacity: on ? 1 : 0.55 }}>{on ? '🔥 Lens' : 'Lens off'}</span>
    </button>
  );
}
