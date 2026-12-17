import { useCallback, useEffect, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { getService, useGit } from '../controller';
import { runOp } from '../ops';
import type { RemoteInfo } from '../types';

const NAME_RE = /^[^\s~^:?*[\\]+$/;

function RemotesBody({ root, close }: { root: string; close(): void }) {
  const [remotes, setRemotes] = useState<RemoteInfo[] | null>(null);
  const [name, setName] = useState('origin');
  const [url, setUrl] = useState('');
  // Default to a free name so the dialog does not open with a validation error on a repo that already has `origin`.
  useEffect(() => { if (remotes && remotes.some((r) => r.name === 'origin')) setName((n) => (n === 'origin' ? 'upstream' : n)); }, [remotes]);
  const load = useCallback((): void => { void getService().remotes(root).then(setRemotes, () => setRemotes([])); }, [root]);
  useEffect(load, [load]);
  const nameErr = name && !NAME_RE.test(name) ? 'Remote names cannot contain spaces or ~ ^ : ? * [ \\' : remotes?.some((r) => r.name === name) ? 'A remote with this name already exists' : '';
  const canAdd = name.length > 0 && url.trim().length > 0 && !nameErr;
  const add = async (): Promise<void> => {
    if (await runOp({ t: 'remoteAdd', name, url: url.trim() }, { label: 'Add Remote', success: `Remote ${name} added` })) { setUrl(''); setName(''); load(); }
  };
  const remove = async (r: RemoteInfo): Promise<void> => {
    if (await runOp({ t: 'remoteRemove', name: r.name }, { label: 'Remove Remote', success: `Remote ${r.name} removed` })) load();
  };
  return (
    <Dialog open title="Git Remotes" width={600} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <div className="git-field"><span>Remotes of {root}</span></div>
      {remotes === null && <div className="git-field"><span>Loading…</span></div>}
      {remotes?.length === 0 && <div className="git-field"><span>No remotes configured.</span></div>}
      {remotes?.map((r) => (
        <div key={r.name} className="git-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <b dir="auto" style={{ minWidth: 80 }}>{r.name}</b>
          <span dir="auto" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.fetchUrl}{r.pushUrl && r.pushUrl !== r.fetchUrl ? ` (push: ${r.pushUrl})` : ''}</span>
          <Button onClick={() => void remove(r)}>Remove</Button>
        </div>
      ))}
      <label className="git-field"><span>New remote name</span><Input value={name} dir="auto" invalid={!!nameErr} onChange={(e) => setName(e.target.value)} /></label>
      <label className="git-field"><span>URL</span><Input value={url} dir="ltr" placeholder="https://github.com/user/repo.git" onChange={(e) => setUrl(e.target.value)} /></label>
      {nameErr && <div className="git-error-text">{nameErr}</div>}
      <div><Button variant="primary" disabled={!canAdd} onClick={() => void add()}>Add Remote</Button></div>
    </Dialog>
  );
}

export function showRemotesDialog(): void {
  const root = useGit.getState().root;
  if (!root) {
    notify({ kind: 'info', title: 'No Git repository', message: 'Create or open a repository first.' });
    return;
  }
  void showDialog<void>((close) => <RemotesBody root={root} close={() => close()} />);
}
