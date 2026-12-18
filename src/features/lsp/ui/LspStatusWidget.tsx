import { executeAction } from '@/actions/registry';
import { unsupportedMessage, useInlayServer } from '@/features/inlay/state';
import { StatusText } from '@/shell/StatusBar';
import { menuSeparator, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { LanguageServerManager } from '../LanguageServerManager';
import { useLanguageServerStatus, type ServerState } from '../stores/statusStore';
import type { MouseEvent as ReactMouseEvent } from 'react';

const LABEL: Record<ServerState, string> = {
  stopped: 'Idle',
  starting: 'Starting…',
  initializing: 'Initializing…',
  indexing: 'Indexing…',
  ready: 'Ready',
  crashed: 'Crashed',
  restarting: 'Restarting…',
};

/** Status bar widget: "C#: Indexing… / Ready / Stopped"; click opens Restart / Show Log / Stop. */
export function LspStatusWidget() {
  const state = useLanguageServerStatus((s) => s.state);
  const progress = useLanguageServerStatus((s) => s.progressMessage);
  const demo = useLanguageServerStatus((s) => s.demo);
  const name = useLanguageServerStatus((s) => s.serverName);
  const error = useLanguageServerStatus((s) => s.error);
  const inlay = useInlayServer();
  const label = `C#: ${LABEL[state]}${demo && state !== 'stopped' ? ' (demo)' : ''}`;
  const tip =
    state === 'stopped'
      ? 'Language server starts when you open a C# file'
      : `${name ?? 'Language server'} — ${state}${progress ? `: ${progress}` : ''}${error ? ` — ${error}` : ''}${inlay.supported === false ? ` — ${unsupportedMessage(inlay.serverName)}` : ''}`;
  const open = (e: ReactMouseEvent<HTMLElement>): void => {
    const items: MenuItem[] = [
      { id: 'lsp-name', label: name ?? 'Language server', disabled: true },
      ...(inlay.supported === false ? [{ id: 'lsp-inlay', label: `Inlay hints: not supported by ${inlay.serverName}${inlay.basicActive ? ' (basic hints active)' : ''}`, disabled: true }] : []),
      menuSeparator('s1'),
      { id: 'lsp-features', label: 'Language Features Diagnostics…', run: () => void executeAction('lsp.showFeatureDiagnostics') },
      state === 'stopped' || state === 'crashed'
        ? { id: 'lsp-start', label: 'Start', run: () => void LanguageServerManager.restart() }
        : { id: 'lsp-restart', label: 'Restart', run: () => void LanguageServerManager.restart() },
      { id: 'lsp-log', label: 'Show Log', run: () => (window.location.hash = '#/dev/lsp') },
      { id: 'lsp-stop', label: 'Stop', disabled: state === 'stopped', run: () => void LanguageServerManager.stop() },
    ];
    showMenuBelow(e.currentTarget, items);
  };
  return (
    <StatusText tooltip={tip} onClick={open}>
      {label}
      {state === 'indexing' && progress ? ` — ${progress}` : ''}
    </StatusText>
  );
}
