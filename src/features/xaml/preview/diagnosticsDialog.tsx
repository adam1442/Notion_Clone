import { useEffect, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { writeClipboard } from '@/ui/clipboard';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import { formatDiagnosticsReport, probeVerdict } from './diagnosticsReport';
import type { DiagnosticsResult } from './protocol';
import { detectDesktopRuntimes } from './runtimeDetect';
import './preview.css';

async function collect(font: string): Promise<{ text: string; res: DiagnosticsResult | null }> {
  const fonts = font.trim() ? [font.trim()] : [];
  const res = await previewHost.diagnostics({ fonts });
  const h = usePreviewHost.getState();
  const rts = await detectDesktopRuntimes().catch(() => null);
  const text = formatDiagnosticsReport(res, {
    demo: h.demo, hostPath: h.path, hostState: h.state, hostMessage: h.message, targetMajor: h.targetMajor, hostMajor: h.wpfMajor,
    runtimes: rts ? rts.map((r) => r.version) : rts, editorTime: new Date().toISOString(),
  });
  return { text, res };
}

function DiagnosticsBody({ close }: { close(): void }) {
  const [font, setFont] = useState('');
  const [busy, setBusy] = useState(true);
  const [out, setOut] = useState<{ text: string; res: DiagnosticsResult | null } | null>(null);
  const run = (f: string): void => {
    setBusy(true);
    void collect(f).then((r) => {
      setOut(r);
      setBusy(false);
    });
  };
  useEffect(() => run(''), []);
  const verdict = font.trim() ? probeVerdict(out?.res ?? null, font.trim()) : 'unknown';
  return (
    <Dialog open title="XAML Preview Diagnostics" width={760} onClose={close} buttons={[{ id: 'copy', label: 'Copy report', onClick: () => void writeClipboard(out?.text ?? '') }, { id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <Input value={font} onChange={(e) => setFont(e.target.value)} placeholder="Font to probe, e.g. Vazirmatn" aria-label="Font to probe" style={{ flex: 1 }} />
        <button className="btn" disabled={busy} onClick={() => run(font)}>{busy ? 'Running…' : 'Run probe'}</button>
      </div>
      {font.trim() && verdict !== 'unknown' && (
        <div style={{ marginBottom: 6, color: verdict === 'applied' ? 'var(--text)' : '#e5a03b' }}>
          {verdict === 'applied' ? `✔ WPF applied “${font.trim()}” (measured width differs from the fallback).` : verdict === 'failed' ? `✖ WPF threw while loading “${font.trim()}” — see the probe line below for the original exception.` : `⚠ “${font.trim()}” measured exactly like the fallback font: not found / not accessible for the host process (or metrically identical).`}
        </div>
      )}
      <pre className="xp-cmd" style={{ maxHeight: 420, overflow: 'auto', margin: 0 }}>{busy && !out ? 'Collecting…' : out?.text}</pre>
    </Dialog>
  );
}

export function showPreviewDiagnostics(): Promise<void> {
  return showDialog<void>((close) => <DiagnosticsBody close={() => close()} />).then(() => undefined);
}
