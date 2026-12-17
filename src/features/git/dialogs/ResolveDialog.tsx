import { useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { useGit } from '../controller';
import { runOp } from '../ops';
import type { FileChange, GitOp } from '../types';
import { showMergeDialog } from './MergeDialog';

const CODES: Record<string, string> = { UU: 'both modified', AA: 'both added', DD: 'both deleted', AU: 'added by us', UA: 'added by them', DU: 'deleted by us', UD: 'deleted by them' };

/** In a rebase the roles are swapped: git’s “ours” is the branch being rebased onto, “theirs” is your commit. */
export const sideFor = (kind: string | null, yours: boolean): 'ours' | 'theirs' => ((kind === 'rebase') === yours ? 'theirs' : 'ours');

export async function acceptSide(path: string, side: 'ours' | 'theirs'): Promise<void> {
  const r = await runOp({ t: 'resolve', path, side }, { label: 'Resolve conflict' });
  if (r) await runOp({ t: 'stage', paths: [path] }, { label: 'Mark resolved', quietErrors: true });
}

function ResolveBody({ close }: { close(): void }) {
  const changes = useGit((s) => s.status?.changes);
  const op = useGit((s) => s.op);
  const [busy, setBusy] = useState(false);
  const list: FileChange[] = (changes ?? []).filter((c) => c.kind === 'conflicted');
  const wrap = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const abort: GitOp | null = op.kind === 'merge' ? { t: 'mergeAbort' } : op.kind === 'rebase' ? { t: 'rebaseAbort' } : op.kind === 'cherry-pick' ? { t: 'cherryPickAbort' } : null;
  return (
    <Dialog open title="Conflicts" width={680} onClose={close} buttons={[
      ...(abort ? [{ id: 'abort', label: `Abort ${op.kind ?? ''}`, onClick: () => void wrap(async () => void (await runOp(abort, { label: `Abort ${op.kind ?? ''}`, success: 'Aborted' }))) }] : []),
      ...(op.kind === 'rebase' && list.length === 0 ? [{ id: 'cont', label: 'Continue Rebase', primary: true, onClick: () => void wrap(async () => void (await runOp({ t: 'rebaseContinue' }, { label: 'Rebase', success: 'Rebase continued' }))) }] : []),
      { id: 'close', label: 'Close', primary: list.length === 0 && op.kind !== 'rebase', onClick: close },
    ]}>
      {list.length === 0 && <p className="git-hint">All conflicts are resolved. {op.kind === 'merge' ? 'Commit the merge from the Commit window.' : ''}</p>}
      <div className="git-list-box tall">
        {list.map((c) => (
          <div key={c.path} className="git-list-row conflict-row">
            <span className="git-badge s-U">!</span>
            <span className="grow ellipsis" dir="auto" title={c.path}>{c.path}</span>
            <span className="git-dim">{CODES[c.conflict ?? 'UU'] ?? c.conflict}</span>
            <Button disabled={busy} onClick={() => void wrap(() => acceptSide(c.path, sideFor(op.kind, true)))}>Accept Yours</Button>
            <Button disabled={busy} onClick={() => void wrap(() => acceptSide(c.path, sideFor(op.kind, false)))}>Accept Theirs</Button>
            <Button variant="primary" disabled={busy} onClick={() => void showMergeDialog(c.path)}>Merge…</Button>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

export function showResolveDialog(): void {
  void showDialog<void>((close) => <ResolveBody close={() => close()} />);
}
