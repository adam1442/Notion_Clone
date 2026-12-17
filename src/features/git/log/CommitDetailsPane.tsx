import { useEffect, useState } from 'react';
import { getService, useGit } from '../controller';
import type { CommitDetails } from '../types';
import { fullDate, shortHash } from '../utils';
import { ChangedFilesView } from '../ui/ChangedFilesView';
import { useLogUi } from './logStore';

/** Right pane of the Log: full message, people, parents, refs, changed files with embedded diff. */
export function CommitDetailsPane() {
  const root = useGit((s) => s.root);
  const hash = useLogUi((s) => s.selected);
  const [d, setD] = useState<CommitDetails | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setD(null);
    setErr(null);
    if (!root || !hash) return;
    let live = true;
    void getService().details(root, hash).then((x) => live && setD(x)).catch((e) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [root, hash]);

  if (!hash) return <div className="git-dim pad">Select a commit to see its details</div>;
  if (err) return <div className="git-error-text pad">{err}</div>;
  if (!d || !root) return <div className="git-dim pad">Loading…</div>;
  const c = d.commit;
  const parent = c.parents[0] ? `${c.hash}^` : '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
  return (
    <div className="git-details">
      <div className="git-d-head">
        <div className="git-d-subject" dir="auto">{c.subject}</div>
        {c.body && <pre className="git-d-body" dir="auto">{c.body}</pre>}
        <div className="git-d-meta">
          <span className="git-hash" title={c.hash}>{shortHash(c.hash)}</span>
          <span dir="auto">{c.author}</span> <span className="git-dim">&lt;{c.email}&gt;</span>
          <span className="git-dim" title={fullDate(c.time)}> on {fullDate(c.time)}</span>
        </div>
        {(d.committer !== c.author || d.committerTime !== c.time) && <div className="git-dim">Committed by <span dir="auto">{d.committer}</span> on {fullDate(d.committerTime)}</div>}
        {c.parents.length > 0 && (
          <div className="git-dim">Parents: {c.parents.map((p) => <button key={p} className="git-link" onClick={() => useLogUi.getState().select(p)}>{shortHash(p)}</button>)}</div>
        )}
        {c.refs.length > 0 && <div className="git-chips">{c.refs.map((r) => <span key={r.kind + r.name} className={`git-chip ${r.kind}`}>{r.name}</span>)}</div>}
      </div>
      <div className="git-d-files"><ChangedFilesView root={root} a={parent} b={c.hash} files={d.files} layout="v" /></div>
    </div>
  );
}
