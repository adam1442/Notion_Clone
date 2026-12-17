import { useEffect, useState } from 'react';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { getService } from '../controller';
import { getGitSettings } from '../settings';
import type { ChangedFile, CommitInfo } from '../types';
import { relTime, shortHash } from '../utils';

export interface PushChoice {
  remote: string;
  branch: string;
  setUpstream: boolean;
  forceWithLease: boolean;
  tags: boolean;
}

interface Props {
  root: string;
  branch: string;
  upstream?: string;
  remotes: string[];
  close(v?: PushChoice | null): void;
}

/** Push dialog: commits to be pushed, their changed files, remote/branch picker, force-with-lease. */
export function PushDialog({ root, branch, upstream, remotes, close }: Props) {
  const [commits, setCommits] = useState<CommitInfo[] | null>(null);
  const [files, setFiles] = useState<ChangedFile[]>([]);
  const [remote, setRemote] = useState(upstream?.split('/')[0] ?? remotes[0] ?? 'origin');
  const [target, setTarget] = useState(upstream ? upstream.slice(upstream.indexOf('/') + 1) : branch);
  const [force, setForce] = useState(getGitSettings().pushForceWithLease);
  const [tags, setTags] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const svc = getService();
      const out = upstream ? await svc.outgoing(root).catch(() => []) : [];
      if (!live) return;
      setCommits(out);
      if (upstream && out.length > 0) setFiles(await svc.diffFiles(root, upstream, 'HEAD').catch(() => []));
    })();
    return () => {
      live = false;
    };
  }, [root, upstream]);

  const noRemote = remotes.length === 0;
  return (
    <Dialog open title={`Push Commits to ${remote}/${target}`} width={640} onClose={() => close(null)} buttons={[
      { id: 'c', label: 'Cancel', onClick: () => close(null) },
      { id: 'ok', label: 'Push', primary: true, disabled: noRemote || !target.trim(), onClick: () => close({ remote, branch: target.trim(), setUpstream: !upstream, forceWithLease: force, tags }) },
    ]}>
      {noRemote && <div className="git-error-text">No remotes configured. Add one in Settings ▸ Version Control ▸ Git, or run “git remote add”.</div>}
      <div className="git-row">
        <label className="git-field grow"><span>Remote</span><Select options={remotes.map((r) => ({ value: r, label: r }))} value={remote} onChange={setRemote} /></label>
        <label className="git-field grow2"><span>Remote branch</span><Input value={target} dir="auto" onChange={(e) => setTarget(e.target.value)} /></label>
      </div>
      <div className="git-section-title">{commits === null ? 'Loading commits…' : upstream ? `${commits.length} commit${commits.length === 1 ? '' : 's'} to push` : `New branch ${branch} will be published (upstream will be set)`}</div>
      <div className="git-list-box">
        {(commits ?? []).map((c) => (
          <div key={c.hash} className="git-list-row">
            <span className="git-hash">{shortHash(c.hash)}</span><span className="grow ellipsis" dir="auto">{c.subject}</span><span className="git-dim">{c.author} · {relTime(c.time)}</span>
          </div>
        ))}
      </div>
      {files.length > 0 && <div className="git-section-title">{files.length} changed file{files.length > 1 ? 's' : ''}</div>}
      {files.length > 0 && (
        <div className="git-list-box short">
          {files.map((f) => <div key={f.path} className="git-list-row"><span className={`git-badge s-${f.status}`}>{f.status}</span><span className="ellipsis" dir="auto">{f.path}</span></div>)}
        </div>
      )}
      <div className="git-row">
        <Checkbox checked={force} onChange={setForce} label="Force push (--force-with-lease)" />
        <Checkbox checked={tags} onChange={setTags} label="Push tags" />
      </div>
    </Dialog>
  );
}
