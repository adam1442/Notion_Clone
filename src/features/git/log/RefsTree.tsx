import { useState } from 'react';
import { UiIcon } from '@/ui/icons/UiIcon';
import { showContextMenu } from '@/ui/contextMenu';
import { checkoutBranch, compareWithCurrent, newBranch } from '../branchActions';
import { useGit } from '../controller';
import { runOp } from '../ops';
import { branchMenu } from '../ui/BranchesPopup';
import { currentBranchName } from '../branchActions';
import { useLogUi } from './logStore';

function Section({ title, children, open: o = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(o);
  return (
    <div>
      <div className="git-ref-title" role="button" tabIndex={0} onClick={() => setOpen(!open)} onKeyDown={(e) => e.key === 'Enter' && setOpen(!open)}>
        <UiIcon name={open ? 'chevron-down' : 'chevron-right'} size={12} />{title}
      </div>
      {open && children}
    </div>
  );
}

/** Left pane of the Log: HEAD, Local, Remote (per remote), Tags. Click filters the log; right-click shows branch actions. */
export function RefsTree() {
  const refs = useGit((s) => s.refs);
  const head = useGit((s) => s.status?.branch.head ?? null);
  const filter = useLogUi((s) => s.filter);
  const set = useLogUi.getState().patchFilter;
  const local = (refs?.branches ?? []).filter((b) => !b.isRemote);
  const remote = (refs?.branches ?? []).filter((b) => b.isRemote);
  const remotes = [...new Set(remote.map((b) => b.remote ?? ''))];
  const row = (label: string, rev: string | undefined, all: boolean, key: string, extra?: { onContext?(e: React.MouseEvent): void; icon?: 'branch' | 'tag' | 'star'; dbl?(): void }) => (
    <div key={key} className="git-ref-row" data-active={(filter.rev === rev && filter.all === all) || undefined} onClick={() => set({ rev, all })} onDoubleClick={extra?.dbl} onContextMenu={extra?.onContext}>
      <UiIcon name={extra?.icon ?? 'branch'} size={12} /><span className="ellipsis" dir="auto">{label}</span>
    </div>
  );
  return (
    <div className="git-refs" aria-label="Branches and tags">
      {row('All', undefined, true, 'all', { icon: 'star' })}
      {row(`HEAD (${head ?? 'detached'})`, 'HEAD', false, 'head')}
      <Section title="Local">
        {local.map((b) => row(b.name, b.name, false, b.name, { icon: b.current ? 'star' : 'branch', dbl: () => void checkoutBranch(b), onContext: (e) => showContextMenu(e, branchMenu(b, currentBranchName())) }))}
      </Section>
      {remotes.map((r) => (
        <Section key={r} title={`Remote: ${r}`} open={false}>
          {remote.filter((b) => (b.remote ?? '') === r).map((b) => row(b.name.slice(r.length + 1), b.name, false, b.name, { dbl: () => void checkoutBranch(b), onContext: (e) => showContextMenu(e, branchMenu(b, currentBranchName())) }))}
        </Section>
      ))}
      <Section title="Tags" open={false}>
        {(refs?.tags ?? []).map((t) => row(t.name, t.name, false, `t:${t.name}`, {
          icon: 'tag',
          onContext: (e) => showContextMenu(e, [
            { id: 'co', label: 'Checkout', run: () => void runOp({ t: 'checkout', ref: t.name, detach: true }, { label: 'Checkout' }) },
            { id: 'nb', label: 'New Branch from Tag…', run: () => void newBranch(t.name) },
            { id: 'cmp', label: 'Compare with Current', run: () => compareWithCurrent(t.name) },
            { id: 'del', label: 'Delete Tag', danger: true, run: () => void runOp({ t: 'tagDelete', name: t.name }, { label: 'Delete Tag', success: `Deleted ${t.name}` }) },
          ]),
        }))}
      </Section>
    </div>
  );
}
