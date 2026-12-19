import { useEffect, useMemo, useRef, useState } from 'react';
import { CancellationTokenSource } from '@/core/async';
import { Dialog } from '@/ui/Dialog';
import { basename } from '@/platform/path';
import { EditorService } from '@/features/editor/service/EditorService';
import '@/features/history/history.css';
import { runCleanupWithUi, previewCleanup } from './cleanupService';
import { STEP_META, getProfiles, getProfile } from './profiles';
import { availableScopes } from './scope';
import type { CleanupRequest, CleanupScope, PreviewResult } from './types';
import { Dropdown } from '@/ui/Select';

const SCOPE_LABEL: Record<CleanupScope, string> = { file: 'File', folder: 'Folder', project: 'Project', solution: 'Solution' };

/** Rider-style “Code Cleanup” dialog: scope, profile, preview of dotnet format findings, apply. */
export default function CleanupDialog({ request, onClose }: { request: CleanupRequest; onClose(): void }) {
  const profiles = useMemo(() => getProfiles(), []);
  const [scope, setScope] = useState<CleanupScope>(request.scope);
  const [scopes, setScopes] = useState<CleanupScope[]>([request.scope]);
  const [profileId, setProfileId] = useState(() => getProfile().id);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const cts = useRef<CancellationTokenSource | null>(null);
  const profile = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const req: CleanupRequest = { scope, path: request.path };

  useEffect(() => { void availableScopes(request.path).then((s) => { if (s.length) { setScopes(s); setScope((c) => (s.includes(c) ? c : s[0])); } }); }, [request.path]);
  useEffect(() => { setPreview(null); }, [scope, profileId]);
  useEffect(() => () => cts.current?.cancel(), []);

  const doPreview = async (): Promise<void> => {
    cts.current = new CancellationTokenSource();
    setBusy(true);
    try { setPreview(await previewCleanup(req, profile, cts.current.token)); } finally { setBusy(false); }
  };
  const doRun = (): void => {
    onClose();
    void runCleanupWithUi(req, profile);
  };
  const dotnetSteps = profile.steps.some((s) => STEP_META[s].dotnet);
  const rules = preview ? Object.entries(preview.byRule).sort((a, b) => b[1] - a[1]) : [];

  return (
    <Dialog open title="Cleanup Code" onClose={onClose} width={720} buttons={[
      { id: 'cancel', label: 'Cancel', onClick: onClose },
      { id: 'run', label: 'Run Cleanup', primary: true, disabled: busy || !profile, onClick: doRun },
    ]}>
      <div className="kk-clean">
        <fieldset>
          <legend>Scope</legend>
          {(['file', 'folder', 'project', 'solution'] as CleanupScope[]).map((s) => (
            <label key={s}><input type="radio" name="scope" checked={scope === s} disabled={!scopes.includes(s)} onChange={() => setScope(s)} /> {SCOPE_LABEL[s]}</label>
          ))}
          <div className="kk-hist-note" title={request.path}>{basename(request.path)}</div>
        </fieldset>
        <fieldset>
          <legend>Profile</legend>
          <Dropdown value={profileId} onChange={(e) => setProfileId(e.target.value)} aria-label="Cleanup profile">{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Dropdown>
          <ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>{profile?.steps.map((s, i) => <li key={`${s}${i}`} title={STEP_META[s].hint}>{STEP_META[s].label}{(s === 'dotnetStyle' || s === 'dotnetAnalyzers') ? ` (severity ≥ ${profile.severity}${profile.diagnostics ? `, ${profile.diagnostics}` : ''})` : ''}</li>)}</ol>
          <div className="kk-hist-note">Edit profiles in Settings ▸ Editor ▸ Code Cleanup. Every affected file gets a “Before cleanup” Local History snapshot; you can undo afterwards.</div>
        </fieldset>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button disabled={busy} onClick={() => void doPreview()}>{busy ? 'Analyzing…' : 'Preview'}</button>
          {busy && <button onClick={() => cts.current?.cancel()}>Stop</button>}
          <span className="kk-hist-note">{dotnetSteps ? 'Preview runs “dotnet format --verify-no-changes --report” (read-only) and can take a while on big solutions.' : 'Preview reads the files in scope (read-only).'}</span>
        </div>
        {preview && (
          <fieldset>
            <legend>Preview</legend>
            <div><b>{preview.findings.length}</b> finding(s) in <b>{preview.files}</b> file(s){rules.length ? ' — ' : ''}{rules.slice(0, 8).map(([r, n]) => `${r}: ${n}`).join(' · ')}</div>
            {preview.notes.map((n) => <div key={n} className="kk-hist-note">{n}</div>)}
            <div className="findings">{preview.findings.slice(0, 300).map((f, i) => <div key={i} title={f.file} style={{ cursor: 'pointer' }} onClick={() => void EditorService.openFile(f.file, { line: Math.max(1, f.line), column: Math.max(1, f.col) })}>{basename(f.file)}:{f.line} <b>{f.rule}</b> {f.text}</div>)}{preview.findings.length > 300 && <div>… {preview.findings.length - 300} more</div>}{preview.findings.length === 0 && <div>Nothing to fix.</div>}</div>
            <div className="kk-hist-note">Click a finding to open the file at that line.</div>
          </fieldset>
        )}
      </div>
    </Dialog>
  );
}

/** Used by actions: resolves the anchor of the dialog from the active editor. */
export const activeCleanupRequest = (): CleanupRequest | null => {
  const p = EditorService.activePath;
  return p ? { scope: 'file', path: p } : null;
};
