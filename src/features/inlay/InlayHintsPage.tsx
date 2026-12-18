import { executeAction } from '@/actions/registry';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { Button } from '@/ui/Button';
import PreviewEditor from './Preview';
import { useInlayServer, unsupportedMessage } from './state';

/** Editor ▸ Inlay Hints: server status banner + live preview above the generated settings rows. */
export default function InlayHintsPage() {
  const srv = useInlayServer();
  const state = useLanguageServerStatus((s) => s.state);
  const loading = srv.supported !== null && state !== 'ready';
  return (
    <div>
      {srv.supported === null && <div className="st-note">The language server has not started yet — open a C# file. Hints from Roslyn LS appear once the project has loaded.</div>}
      {srv.supported === false && (
        <div className="st-note" style={{ borderLeft: '3px solid var(--warn, #cca700)', padding: '4px 8px', margin: '4px 0' }}>
          {unsupportedMessage(srv.serverName)}{srv.basicActive ? ' Basic hints (built-in) are active: parameter names for methods declared in open files; no type hints.' : ' Built-in basic hints are switched off (Behavior ▸ “Use built-in basic hints”).'} The “Server hints” options are hidden because this server ignores them.
        </div>
      )}
      {srv.supported === true && loading && <div className="st-note">{srv.serverName} is still loading the project ({state}); no hints appear before it finishes.</div>}
      {srv.supported === true && !loading && <div className="st-note">Hints come from {srv.serverName}. Category options are sent to the server immediately (workspace/didChangeConfiguration) and hints refresh a moment later.</div>}
      <div className="st-toolbar">
        <Button onClick={() => LanguageServerManager.pushConfiguration()} disabled={!LanguageServerManager.running}>Re-send configuration &amp; refresh hints</Button>
        <Button onClick={() => void executeAction('lsp.showFeatureDiagnostics')}>Language Features diagnostics…</Button>
      </div>
      <div className="st-title">Preview (synthetic hints)</div>
      <PreviewEditor mode="inlay" />
    </div>
  );
}
