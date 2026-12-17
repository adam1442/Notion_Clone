import { useCallback, useEffect, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { setVisibleInterval } from '@/core/async';
import { writeClipboard } from '@/ui/clipboard';
import { useGenStatus } from '../generated/status';
import { buildReport, formatReport, type ProjectLoadReport } from './report';
import '@/features/dotnet/tools.css';

/** Services ▸ Output ▸ “Project Load”: why does the language server not see the XAML-generated names? */
export default function ProjectLoadView() {
  const [report, setReport] = useState<ProjectLoadReport | null>(null);
  const [busy, setBusy] = useState(false);
  const phase = useGenStatus((s) => s.phase);
  const last = useGenStatus((s) => s.last);
  const refresh = useCallback(() => void buildReport().then(setReport), []);
  useEffect(() => {
    refresh();
    return setVisibleInterval(refresh, 4000);
  }, [refresh, phase, last]);
  const run = (id: string): void => {
    setBusy(true);
    void Promise.resolve(executeAction(id)).finally(() => {
      setBusy(false);
      refresh();
    });
  };
  const text = report ? formatReport(report) : 'Collecting project load information…';
  const working = busy || (phase !== 'idle' && phase !== 'failed');
  return (
    <div className="kc-pane" style={{ minHeight: 0 }}>
      <div className="kc-toolbar" style={{ flexWrap: 'wrap', gap: 4 }}>
        <button className="kc-toggle" disabled={working} onClick={() => run('lsp.restoreAndReload')} data-tooltip="dotnet restore, regenerate the XAML code and make the language server reload the project">Restore &amp; Reload</button>
        <button className="kc-toggle" disabled={working} onClick={() => run('xaml.regenerateGeneratedCode')} data-tooltip="Run the WPF markup compiler (design-time) and notify the language server">Generate XAML code</button>
        <button className="kc-toggle" disabled={working} onClick={() => run('lsp.restart')}>Restart Language Server</button>
        <button className="kc-toggle" onClick={() => void writeClipboard(text)}>Copy report</button>
        <button className="kc-toggle" onClick={refresh}>Refresh</button>
        <span className="kc-spacer" />
        <span style={{ opacity: 0.7, fontSize: 11 }}>{working ? `${phase}…` : report ? `updated ${new Date(report.at).toLocaleTimeString()}` : ''}</span>
      </div>
      <pre style={{ margin: 0, padding: '8px 12px', overflow: 'auto', flex: 1, fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', userSelect: 'text' }} aria-label="Project load report">{text}</pre>
    </div>
  );
}
