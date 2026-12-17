import { useEffect, useRef, useState } from 'react';
import { platform } from '@/app/services';
import { CancellationTokenSource } from '@/core/async';
import { showDialog } from '@/features/project/dialogs';
import { templateText } from '@/features/project/templates/library';
import { join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { discover, getService, useGit } from '../controller';
import { reportGitError } from '../ops';
import { validateBranchName } from '../utils';

/* ───────── git init ───────── */
function InitBody({ dir, close }: { dir: string; close(): void }) {
  const [branch, setBranch] = useState('main');
  const [ignore, setIgnore] = useState(true);
  const err = validateBranchName(branch);
  const run = async (): Promise<void> => {
    try {
      await getService().init(dir, { branch, gitignore: ignore ? templateText('config/gitignore.txt') : undefined });
      notify({ kind: 'success', title: 'Git repository created', message: dir });
      await discover(dir);
      close();
    } catch (e) {
      reportGitError('Create Git Repository', e, dir);
    }
  };
  return (
    <Dialog open title="Create Git Repository" width={480} onClose={close} buttons={[
      { id: 'c', label: 'Cancel', onClick: close },
      { id: 'ok', label: 'Create', primary: true, disabled: !!err, onClick: () => void run() },
    ]}>
      <label className="git-field"><span>Directory</span><Input value={dir} readOnly dir="auto" /></label>
      <label className="git-field"><span>Initial branch</span><Input value={branch} dir="auto" invalid={!!err} onChange={(e) => setBranch(e.target.value)} /></label>
      {err && <div className="git-error-text">{err}</div>}
      <Checkbox checked={ignore} onChange={setIgnore} label="Add a .gitignore for .NET (from the template catalog)" />
    </Dialog>
  );
}

export function showInitDialog(): void {
  const dir = useGit.getState().workspaceRoot ?? useWorkspace.getState().root;
  if (!dir) {
    notify({ kind: 'info', title: 'No project open', message: 'Open a folder first.' });
    return;
  }
  void showDialog<void>((close) => <InitBody dir={dir} close={() => close()} />);
}

/* ───────── git clone (exported for the Welcome screen) ───────── */
export interface CloneRepositoryDialogProps {
  initialUrl?: string;
  initialDir?: string;
  /** Called with the cloned directory; default opens it as the workspace. */
  onCloned?(dir: string): void;
  onClose(): void;
}

const repoName = (url: string): string => url.replace(/[/\\]+$/, '').replace(/\.git$/, '').split(/[/\\:]/).pop() ?? '';

/** Clone dialog with live `--progress` parsing and cancel. Agent 8 renders this from the Welcome screen. */
export function CloneRepositoryDialog({ initialUrl = '', initialDir = '', onCloned, onClose }: CloneRepositoryDialogProps) {
  const [url, setUrl] = useState(initialUrl);
  const [parent, setParent] = useState(initialDir);
  const [branch, setBranch] = useState('');
  const [progress, setProgress] = useState<{ phase: string; percent: number; detail: string } | null>(null);
  const [running, setRunning] = useState(false);
  const src = useRef<CancellationTokenSource | null>(null);

  useEffect(() => {
    if (initialDir) return;
    void platform().system.info().then((i) => setParent(join(i.homeDir, 'source', 'repos')));
  }, [initialDir]);

  const name = repoName(url);
  const target = name && parent ? join(parent, name) : '';
  const start = async (): Promise<void> => {
    const s = (src.current = new CancellationTokenSource());
    setRunning(true);
    try {
      await getService().clone(url.trim(), target, { branch: branch.trim() || undefined, onProgress: setProgress, token: s.token });
      notify({ kind: 'success', title: 'Repository cloned', message: target });
      onClose();
      if (onCloned) onCloned(target);
      else await useWorkspace.getState().openWorkspace(target);
    } catch (e) {
      reportGitError('Clone', e);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open title="Clone Repository" width={540} onClose={() => { src.current?.cancel(); onClose(); }} buttons={[
      { id: 'c', label: running ? 'Cancel Clone' : 'Cancel', onClick: () => { src.current?.cancel(); if (!running) onClose(); } },
      { id: 'ok', label: 'Clone', primary: true, disabled: running || !url.trim() || !target, onClick: () => void start() },
    ]}>
      <label className="git-field"><span>URL</span><Input value={url} placeholder="https://github.com/user/repo.git" disabled={running} onChange={(e) => setUrl(e.target.value)} autoFocus /></label>
      <label className="git-field"><span>Parent directory</span>
        <div className="git-row">
          <Input value={parent} dir="auto" disabled={running} onChange={(e) => setParent(e.target.value)} />
          <Button disabled={running} onClick={() => void platform().dialog.pickFolder({ title: 'Clone into' }).then((d) => d && setParent(d))}>Browse…</Button>
        </div>
      </label>
      <label className="git-field"><span>Branch (optional)</span><Input value={branch} dir="auto" disabled={running} onChange={(e) => setBranch(e.target.value)} /></label>
      {target && <div className="git-dim">Will clone into: <span dir="auto">{target}</span></div>}
      {progress && (
        <div className="git-progress" aria-label="Clone progress">
          <div className="git-progress-bar"><div style={{ width: `${progress.percent}%` }} /></div>
          <span className="git-dim">{progress.phase} {progress.percent}% {progress.detail}</span>
        </div>
      )}
    </Dialog>
  );
}

export function showCloneDialog(o: Partial<Omit<CloneRepositoryDialogProps, 'onClose'>> = {}): void {
  void showDialog<void>((close) => <CloneRepositoryDialog {...o} onClose={() => close()} />);
}
