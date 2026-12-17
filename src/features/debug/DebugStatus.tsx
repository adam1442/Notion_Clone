import { StatusText } from '@/shell/StatusBar';
import { useLayout } from '@/state/layout.store';
import { showContextMenu } from '@/ui/menuStore';
import { DebugSession } from './session';
import { useDebug } from './state';
import { useDebugUi } from './uiStore';

/** Status bar widget: state · thread · location; click opens the session menu. */
export function DebugStatus() {
  const status = useDebug((s) => s.status); const frames = useDebug((s) => s.frames); const id = useDebug((s) => s.frameId);
  const threads = useDebug((s) => s.threads); const threadId = useDebug((s) => s.threadId); const attached = useDebug((s) => s.attached);
  if (status === 'idle') return null;
  const frame = frames.find((f) => f.id === id); const thread = threads.find((t) => t.id === threadId);
  const location = frame?.source?.path ? ` — ${frame.source.path.split(/[\\/]/).pop()}:${frame.line}` : '';
  const paused = status === 'paused';
  return (
    <StatusText tooltip="Debug session menu" onClick={(e) => showContextMenu(e, [
      { id: 'show', label: 'Show Debug Window', run: () => useLayout.getState().showToolWindow('debug') },
      { id: 'resume', label: paused ? 'Resume' : 'Pause', disabled: status !== 'paused' && status !== 'running', run: () => void DebugSession.command(paused ? 'continue' : 'pause') },
      { id: 'bps', label: 'Breakpoints…', run: () => useDebugUi.getState().openBreakpoints() },
      { id: 'sep', label: '', separator: true },
      ...(attached ? [{ id: 'detach', label: 'Detach (keep process running)', run: () => void DebugSession.detach() }] : [{ id: 'stop', label: 'Stop', run: () => void DebugSession.stop(true) }]),
    ])}>{attached ? 'Attached' : 'Debugging'} — {status}{paused && thread ? ` · ${thread.name || `thread ${thread.id}`}` : ''}{location}</StatusText>
  );
}
