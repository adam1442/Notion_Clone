import { executeAction } from '@/actions/registry';
import { Button } from '@/ui/Button';
import { notify } from '@/state/notifications.store';
import PreviewEditor from '../inlay/Preview';
import { clearCodeLensCache } from './provider';
import { useSettings } from '@/state/settings.store';

/** Editor ▸ CodeLens: warnings, cache/diagnostics buttons and a live appearance preview above the generated rows. */
export default function CodeLensPage() {
  const scope = useSettings((s) => s.values['lsp.analysisScope']);
  const refs = useSettings((s) => s.values['codelens.references']);
  return (
    <div>
      {refs !== false && (
        <div className="st-note" style={{ borderLeft: '3px solid var(--warn, #cca700)', padding: '4px 8px', margin: '4px 0' }}>
          “References” CodeLens is expensive on large solutions (Roslyn computes it per symbol). Current analysis scope: <b>{String(scope ?? 'openFiles')}</b> — keep it on “open files” on weak machines.
        </div>
      )}
      <div className="st-toolbar">
        <Button onClick={() => notify({ kind: 'info', title: 'CodeLens cache cleared', message: `${clearCodeLensCache()} entries`, timeoutMs: 2500 })}>Clear cache</Button>
        <Button onClick={() => void executeAction('lsp.showFeatureDiagnostics')}>Language Features diagnostics…</Button>
      </div>
      <div className="st-title">Preview (synthetic lenses — appearance only)</div>
      <PreviewEditor mode="codelens" />
    </div>
  );
}
