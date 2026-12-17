import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { executeAction } from '@/actions/registry';
import { invalidateEditorConfig, refreshEditorConfig } from '@/features/editor/service/documents';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Dialog } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { diffPreview, EC_LABELS, EC_SEVERITIES, setDiagnosticSeverity, type EcSeverity } from '../editorconfig';

const BOM = [0xef, 0xbb, 0xbf];

interface Props { code: string; initial: EcSeverity; onClose(): void; onWritten(text: string): void }

/** Confirmation dialog: diff preview of the .editorconfig change. This changes REAL compiler/analyzer behavior. */
export function EditorConfigDialog({ code, initial, onClose, onWritten }: Props) {
  const root = useWorkspace((s) => s.root);
  const path = root ? `${root.replace(/\/$/, '')}/.editorconfig` : null;
  const [sev, setSev] = useState<EcSeverity>(initial);
  const [orig, setOrig] = useState<{ text: string; bom: boolean; exists: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    void platform().fs.readBytes(path).then(
      (b) => { const bom = b.length >= 3 && BOM.every((x, i) => b[i] === x); if (alive) setOrig({ text: new TextDecoder().decode(bom ? b.subarray(3) : b), bom, exists: true }); },
      () => { if (alive) setOrig({ text: '', bom: false, exists: false }); },
    );
    return () => { alive = false; };
  }, [path]);

  const next = useMemo(() => (orig ? setDiagnosticSeverity(orig.text, code, sev) : ''), [orig, code, sev]);
  const diff = useMemo(() => (orig ? diffPreview(orig.text, next) : []), [orig, next]);

  const write = async (): Promise<void> => {
    if (!path || !orig) return;
    setBusy(true);
    try {
      const body = new TextEncoder().encode(next);
      const bytes = orig.bom ? Uint8Array.from([...BOM, ...body]) : body;
      await platform().fs.writeBytes(path, bytes);
      invalidateEditorConfig();
      await refreshEditorConfig();
      onWritten(next);
      notify({
        kind: 'success', title: `${code} = ${sev} written to .editorconfig`, message: 'The language server must reload to apply it.', timeoutMs: 9000,
        actions: [{ label: 'Restart language server', run: () => void executeAction('lsp.restart') }],
      });
      onClose();
    } catch (err) {
      notify({ kind: 'error', title: 'Could not write .editorconfig', message: err instanceof Error ? err.message : String(err) });
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={`Write ${code} severity to .editorconfig`}
      width={620}
      onClose={onClose}
      buttons={[
        { id: 'cancel', label: 'Cancel', onClick: onClose },
        { id: 'write', label: orig?.exists === false ? 'Create and write' : 'Write', primary: true, disabled: !path || !orig || busy, onClick: () => void write() },
      ]}
    >
      <div className="dx-warn">
        <b>This changes real compiler / analyzer behavior</b> for everyone using this repository (build output, CI, other IDEs) — unlike the client-side overrides, which only change how diagnostics are shown here. The language server has to reload to apply it.
      </div>
      {path ? <div className="st-note">File: {path}</div> : <div className="st-error">Open a folder first — there is no workspace .editorconfig to write.</div>}
      <div className="st-toolbar">
        <span>dotnet_diagnostic.{code}.severity =</span>
        <Select aria-label="Severity" value={sev} options={EC_SEVERITIES.map((s) => ({ value: s, label: EC_LABELS[s] }))} onChange={(v) => setSev(v as EcSeverity)} />
      </div>
      <div className="dx-diff" aria-label="Diff preview">
        {orig && diff.length === 0 ? 'No change.' : diff.map((l, i) => <div key={i} className={l[0] === '+' ? 'dx-add' : l[0] === '-' ? 'dx-del' : undefined}>{l || ' '}</div>)}
      </div>
    </Dialog>
  );
}
