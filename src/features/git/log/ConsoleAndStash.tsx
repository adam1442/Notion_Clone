import { useEffect, useRef, useState } from 'react';
import { showDialog, confirmDialog } from '@/features/project/dialogs';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { clearGitConsole, useGitConsole } from '../cli/runner';
import { currentRoot, useGit } from '../controller';
import { showCompareDialog } from '../dialogs/CompareDialog';
import { runOp } from '../ops';
import { relTime } from '../utils';

const hms = (t: number): string => new Date(t).toLocaleTimeString([], { hour12: false });

/** Git Console tab: ring buffer of the last 500 commands with exit codes and timings. */
export function ConsoleView() {
  const entries = useGitConsole((s) => s.entries);
  const [bg, setBg] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const shown = bg ? entries : entries.filter((e) => !e.quiet || (e.code !== 0 && !e.running));
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [shown.length]);
  return (
    <div className="git-console">
      <div className="git-toolbar">
        <Checkbox checked={bg} onChange={setBg} label="Show background commands (status, refs)" />
        <span className="git-spacer" />
        <Button onClick={clearGitConsole}>Clear</Button>
      </div>
      <div className="git-console-body" role="log">
        {shown.length === 0 && <div className="git-dim pad">No commands yet.</div>}
        {shown.map((e) => (
          <div key={e.id} className="git-console-entry">
            <span className="git-dim">{hms(e.time)}</span> <span className="git-cmd" dir="auto">{e.command}</span>{' '}
            {e.running ? <span className="git-dim">running…</span> : <span className={e.code === 0 ? 'git-ok' : 'git-err'}>exit {String(e.code)} · {e.ms} ms</span>}
            {e.stderr && e.code !== 0 && <pre className="git-console-err">{e.stderr}</pre>}
          </div>
        ))}
        <div ref={end} />
      </div>
    </div>
  );
}

function StashDialog({ close }: { close(v?: { message: string; untracked: boolean } | null): void }) {
  const [m, setM] = useState('');
  const [u, setU] = useState(false);
  return (
    <Dialog open title="Stash Changes" width={460} onClose={() => close(null)} buttons={[
      { id: 'c', label: 'Cancel', onClick: () => close(null) },
      { id: 'ok', label: 'Stash', primary: true, onClick: () => close({ message: m.trim(), untracked: u }) },
    ]}>
      <label className="git-field"><span>Message</span><Input value={m} dir="auto" onChange={(e) => setM(e.target.value)} autoFocus /></label>
      <Checkbox checked={u} onChange={setU} label="Include untracked files" />
    </Dialog>
  );
}

/** Stash tab: push (message + include untracked), list, apply / pop / drop / show diff. */
export function StashView() {
  const stashes = useGit((s) => s.stashes);
  return (
    <div className="git-stash">
      <div className="git-toolbar">
        <Button variant="primary" onClick={async () => {
          const r = await showDialog<{ message: string; untracked: boolean } | null>((close) => <StashDialog close={close} />);
          if (r) await runOp({ t: 'stashPush', message: r.message, includeUntracked: r.untracked }, { label: 'Stash', success: 'Changes stashed' });
        }}>Stash Changes…</Button>
      </div>
      <div className="git-stash-list">
        {stashes.length === 0 && <div className="git-dim pad">No stashes.</div>}
        {stashes.map((s) => (
          <div key={s.ref} className="git-list-row">
            <span className="git-hash">{s.ref}</span>
            <span className="grow ellipsis" dir="auto">{s.message}</span>
            <span className="git-dim">{s.branch} · {relTime(s.time)}</span>
            <Button onClick={() => { const r = currentRoot(); if (r) showCompareDialog(r, `${s.ref}^`, s.ref, `Stash: ${s.message}`); }}>Show</Button>
            <Button onClick={() => void runOp({ t: 'stashApply', index: s.index }, { label: 'Apply stash', success: 'Stash applied' })}>Apply</Button>
            <Button onClick={() => void runOp({ t: 'stashPop', index: s.index }, { label: 'Pop stash', success: 'Stash popped' })}>Pop</Button>
            <Button onClick={async () => { if (await confirmDialog({ title: 'Drop Stash', message: `Drop ${s.ref}? This cannot be undone.`, confirmLabel: 'Drop' })) await runOp({ t: 'stashDrop', index: s.index }, { label: 'Drop stash', success: 'Stash dropped' }); }}>Drop</Button>
          </div>
        ))}
      </div>
    </div>
  );
}
