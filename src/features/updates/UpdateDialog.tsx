import { useState } from 'react';
import { APP_NAME } from '@/app/brand';
import { APP_VERSION } from '@/app/version';
import { Dialog, type DialogButton } from '@/ui/Dialog';
import { showDialog } from '@/features/project/dialogs';
import { formatBytes } from './semver';
import { applyUpdate, cancelDownload, checkForUpdates, downloadUpdate, skipVersion, updateChannel, useUpdates } from './updateService';

function Body({ force, setForce }: { force: boolean; setForce(v: boolean): void }) {
  const s = useUpdates();
  const m = s.manifest;
  const pct = s.progress.total > 0 ? Math.min(100, Math.round((s.progress.received / s.progress.total) * 100)) : 0;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="st-note">Installed: {APP_VERSION} · channel: {updateChannel()}</div>
      {s.phase === 'checking' && <div>Checking for updates…</div>}
      {s.phase === 'uptodate' && <div>{APP_NAME} is up to date{m ? ` (latest published: ${m.version})` : ''}.</div>}
      {s.error && <div role="alert" style={{ color: 'var(--danger, #d9534f)' }}>{s.error}</div>}
      {m && (s.phase === 'available' || s.phase === 'downloading' || s.phase === 'verifying' || s.phase === 'ready' || s.phase === 'applying') && (
        <>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Version {m.version}{m.publishedAt ? ` · ${m.publishedAt.slice(0, 10)}` : ''} · {formatBytes(m.size)}</div>
          {m.notes && <div className="st-list" style={{ maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap', padding: 8 }} dir="auto">{m.notes}</div>}
          {s.downgrade && (
            <label className="st-inline" style={{ gap: 6 }}>
              <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
              <span>This version is OLDER than the installed one. Install it anyway.</span>
            </label>
          )}
          <div className="st-note">The package is not code-signed: Windows SmartScreen or antivirus may warn about it. It is only installed when its SHA-256 matches the manifest. Your <code>data</code> folder is never touched; the previous version is kept as <code>.old</code> for rollback.</div>
        </>
      )}
      {(s.phase === 'downloading' || s.phase === 'verifying') && (
        <div>
          <div style={{ height: 8, borderRadius: 4, background: 'var(--border, #444)', overflow: 'hidden' }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ height: '100%', width: `${s.phase === 'verifying' ? 100 : pct}%`, background: 'var(--accent, #3574f0)' }} />
          </div>
          <div className="st-note">{s.phase === 'verifying' ? 'Verifying size and SHA-256…' : `${formatBytes(s.progress.received)} of ${formatBytes(s.progress.total)} (${pct}%)`}</div>
        </div>
      )}
      {s.phase === 'ready' && <div>The update is downloaded and verified. Save your work: the app will close and restart by itself.</div>}
      {s.phase === 'applying' && <div>Starting the installer helper…</div>}
    </div>
  );
}

function UpdateDialog({ close }: { close(): void }) {
  const phase = useUpdates((s) => s.phase);
  const downgrade = useUpdates((s) => s.downgrade);
  const [force, setForce] = useState(false);
  const buttons: DialogButton[] = [];
  if (phase === 'available') {
    buttons.push({ id: 'skip', label: 'Skip this version', onClick: () => { skipVersion(); close(); } });
    buttons.push({ id: 'later', label: 'Later', onClick: close });
    buttons.push({ id: 'dl', label: 'Download', primary: true, disabled: downgrade && !force, onClick: () => void downloadUpdate() });
  } else if (phase === 'downloading') buttons.push({ id: 'cancel', label: 'Cancel download', onClick: cancelDownload });
  else if (phase === 'ready') {
    buttons.push({ id: 'later', label: 'Later', onClick: close });
    buttons.push({ id: 'apply', label: 'Restart and update', primary: true, onClick: () => void applyUpdate() });
  } else if (phase === 'error') {
    buttons.push({ id: 'retry', label: 'Check again', onClick: () => void checkForUpdates() });
    buttons.push({ id: 'close', label: 'Close', primary: true, onClick: close });
  } else if (phase !== 'verifying' && phase !== 'applying' && phase !== 'checking') buttons.push({ id: 'close', label: 'Close', primary: true, onClick: close });
  return (
    <Dialog open title="Software Update" width={560} onClose={phase === 'downloading' || phase === 'verifying' || phase === 'applying' ? () => undefined : close} buttons={buttons}>
      <Body force={force} setForce={setForce} />
    </Dialog>
  );
}

let open = false;
export function showUpdateDialog(): void {
  if (open) return;
  open = true;
  void showDialog<void>((close) => <UpdateDialog close={close} />).finally(() => { open = false; });
}

/** Action entry: check (manual) then show the dialog. */
export async function checkAndShow(): Promise<void> {
  showUpdateDialog();
  await checkForUpdates();
}
