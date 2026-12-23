import { useEffect, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { writeClipboard } from '@/ui/clipboard';
import { useWorkspace } from '@/state/workspace.store';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import { revokeAssemblyTrust } from './trust';
import { compareRuntime, runtimeHelp, type DesktopRuntime } from './runtimeCheck';
import { detectDesktopRuntimes } from './runtimeDetect';
import './preview.css';

/** Custom block of Settings ▸ Editor ▸ XAML Preview (the generated rows follow it). */
export default function XamlPreviewSettingsPage() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const host = usePreviewHost();
  const root = useWorkspace((s) => s.root);
  const [runtimes, setRuntimes] = useState<DesktopRuntime[] | null | undefined>(undefined);
  useEffect(() => void detectDesktopRuntimes().then(setRuntimes), []);
  const verdict = compareRuntime(host.wpfMajor, host.targetMajor);
  return (
    <div className="xp-set">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy} onClick={() => { setBusy(true); void previewHost.test().then((r) => { setResult(r); setBusy(false); }); }}>Test host</button>
        <button className="btn" onClick={() => void previewHost.restart()}>Restart host</button>
        <button className="btn" onClick={() => void previewHost.stop('settings')}>Stop host</button>
        {root && <button className="btn" onClick={() => void revokeAssemblyTrust(root).then(() => setResult({ ok: true, text: 'Assembly-loading confirmation cleared for this workspace.' }))}>Forget assembly trust (this workspace)</button>}
        <span className="xp-badge">{host.state}{host.pid ? ` · pid ${host.pid}` : ''}</span>
      </div>
      {result && <pre className="xp-cmd" style={{ color: result.ok ? 'var(--text)' : '#e5534b' }}>{result.text}</pre>}
      <div style={{ color: 'var(--text-2)' }}>
        Needs a .NET Desktop Runtime ≥ 8; the newest installed one is used (RollForward=LatestMajor), so a project targeting net10/net11 previews on WPF 10/11.{' '}
        <button className="btn" onClick={() => void writeClipboard(runtimeHelp(host.targetMajor).command ?? runtimeHelp(8).command ?? '')}>Copy install command{host.targetMajor ? ` (.NET ${host.targetMajor})` : ''}</button>{' '}
        <button className="btn" onClick={() => void executeAction('xaml.preview.diagnostics')}>Diagnostics…</button>
      </div>
      <div style={{ color: 'var(--text-2)' }}>
        Installed Desktop Runtimes: {runtimes === undefined ? 'checking…' : runtimes === null ? 'could not run “dotnet --list-runtimes”' : runtimes.length ? runtimes.map((r) => r.version).join(', ') : 'none found'}
        {host.wpfMajor ? ` · the host runs WPF ${host.wpfMajor}` : ''}{host.protocol ? ` · protocol ${host.protocol}` : ''}
      </div>
      {verdict.level === 'older' && <div style={{ color: '#e5a03b' }}>{verdict.message}</div>}
    </div>
  );
}
