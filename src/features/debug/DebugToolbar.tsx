import { useSetting } from '@/features/settings/api';
import { DebugSession } from './session';
import { useDebug } from './state';

/** Compact strip floating over the editor area while a session exists (setting `debug.showToolbar`). */
export function DebugToolbar() {
  const status = useDebug((s) => s.status); const attached = useDebug((s) => s.attached); const on = useSetting<boolean>('debug.showToolbar');
  if (!on || status === 'idle') return null;
  const paused = status === 'paused';
  return (
    <div className="debug-floating" role="toolbar" aria-label="Debug toolbar">
      <button disabled={!paused} title="Resume (F9)" onClick={() => void DebugSession.command('continue')}>▶</button>
      <button disabled={status !== 'running'} title="Pause" onClick={() => void DebugSession.command('pause')}>⏸</button>
      <button disabled={!paused} title="Step Over (F8)" onClick={() => void DebugSession.command('next')}>⤼</button>
      <button disabled={!paused} title="Step Into (F7)" onClick={() => void DebugSession.command('stepIn')}>⤓</button>
      <button disabled={!paused} title="Step Out (Shift+F8)" onClick={() => void DebugSession.command('stepOut')}>⤒</button>
      <button title={attached ? 'Detach' : 'Stop (Ctrl+F2)'} onClick={() => void DebugSession.stop(true)}>{attached ? '⏏' : '■'}</button>
    </div>
  );
}
