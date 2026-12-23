import { useSetting } from '@/features/settings/api';
import { DebugButton } from './DebugButton';
import { DebugSession } from './session';
import { useDebug } from './state';

/** Compact strip floating over the editor area while a session exists (setting `debug.showToolbar`). */
export function DebugToolbar() {
  const status = useDebug((s) => s.status); const attached = useDebug((s) => s.attached); const on = useSetting<boolean>('debug.showToolbar');
  if (!on || status === 'idle') return null;
  const paused = status === 'paused';
  return (
    <div className="debug-floating" role="toolbar" aria-label="Debug toolbar">
      <DebugButton icon="debug-resume" disabled={!paused} title="Resume Program (F9)" onClick={() => void DebugSession.command('continue')} />
      <DebugButton icon="debug-pause" disabled={status !== 'running'} title="Pause Program" onClick={() => void DebugSession.command('pause')} />
      <span className="dbg-sep" />
      <DebugButton icon="debug-step-over" disabled={!paused} title="Step Over (F8)" onClick={() => void DebugSession.command('next')} />
      <DebugButton icon="debug-step-into" disabled={!paused} title="Step Into (F7)" onClick={() => void DebugSession.command('stepIn')} />
      <DebugButton icon="debug-step-out" disabled={!paused} title="Step Out (Shift+F8)" onClick={() => void DebugSession.command('stepOut')} />
      <DebugButton icon="debug-run-to-cursor" disabled={!paused} title="Run to Cursor (Alt+F9)" onClick={() => void DebugSession.runToCursor()} />
      <span className="dbg-sep" />
      {attached
        ? <DebugButton icon="debug-detach" title="Detach (the process keeps running)" onClick={() => void DebugSession.stop(true)} />
        : <DebugButton icon="debug-stop" title="Stop (Ctrl+F2)" onClick={() => void DebugSession.stop(true)} />}
    </div>
  );
}
