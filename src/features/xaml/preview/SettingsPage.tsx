import { useState } from 'react';
import { writeClipboard } from '@/ui/clipboard';
import { useWorkspace } from '@/state/workspace.store';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import { revokeAssemblyTrust } from './trust';
import './preview.css';

/** Custom block of Settings ▸ Editor ▸ XAML Preview (the generated rows follow it). */
export default function XamlPreviewSettingsPage() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const host = usePreviewHost();
  const root = useWorkspace((s) => s.root);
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
        Needs the .NET 8+ Desktop Runtime. <button className="btn" onClick={() => void writeClipboard('winget install Microsoft.DotNet.DesktopRuntime.8')}>Copy install command</button>
      </div>
    </div>
  );
}
