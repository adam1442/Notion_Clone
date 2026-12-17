import { confirmDialog } from '@/features/project/dialogs';
import { notify } from '@/state/notifications.store';
import { currentRoot, getService, refreshAll, useGit } from './controller';
import { showCompareDialog } from './dialogs/CompareDialog';
import { reportGitError, runOp } from './ops';
import { promptText } from './ui/prompts';
import { GitError, type BranchInfo, type ResetMode } from './types';
import { shortHash, validateBranchName } from './utils';

const names = (): string[] => (useGit.getState().refs?.branches ?? []).filter((b) => !b.isRemote).map((b) => b.name);
export const currentBranchName = (): string | null => useGit.getState().status?.branch.head ?? null;
const curLabel = (): string => currentBranchName() ?? 'HEAD';

export async function checkoutBranch(b: BranchInfo): Promise<void> {
  if (b.isRemote) {
    const short = b.name.slice(b.name.indexOf('/') + 1);
    const exists = names().includes(short);
    await runOp(exists ? { t: 'checkout', ref: short } : { t: 'checkout', ref: short, create: true, start: b.name }, { label: 'Checkout', success: `Switched to ${short}` });
  } else await runOp({ t: 'checkout', ref: b.name }, { label: 'Checkout', success: `Switched to ${b.name}` });
}

export async function newBranch(start?: string, checkout = true): Promise<void> {
  const name = await promptText({ title: start ? `New Branch from ${start}` : 'New Branch', label: 'New branch name', okLabel: 'Create', validate: (v) => validateBranchName(v, names()) });
  if (!name) return;
  if (checkout) await runOp({ t: 'checkout', ref: name, create: true, start }, { label: 'New Branch', success: `Created and switched to ${name}` });
  else await runOp({ t: 'checkout', ref: name, create: true, start }, { label: 'New Branch' });
}

export async function checkoutRevision(): Promise<void> {
  const tags = (useGit.getState().refs?.tags ?? []).map((t) => t.name).slice(0, 8).join(', ');
  const rev = await promptText({ title: 'Checkout Tag or Revision', label: tags ? `Tag, branch or commit hash (tags: ${tags}…)` : 'Tag, branch or commit hash', okLabel: 'Checkout' });
  if (rev) await runOp({ t: 'checkout', ref: rev, detach: true }, { label: 'Checkout', success: `HEAD is now at ${rev}` });
}

export async function renameBranch(b: BranchInfo): Promise<void> {
  const to = await promptText({ title: 'Rename Branch', label: `New name for ${b.name}`, initial: b.name, okLabel: 'Rename', validate: (v) => (v === b.name ? 'Enter a different name' : validateBranchName(v, names())) });
  if (to) await runOp({ t: 'branchRename', from: b.name, to }, { label: 'Rename Branch', success: `Renamed to ${to}` });
}

export async function deleteBranch(b: BranchInfo): Promise<void> {
  const root = currentRoot();
  if (!root) return;
  const remote = b.isRemote ? b.name.slice(0, b.name.indexOf('/')) : undefined;
  const name = b.isRemote ? b.name.slice(b.name.indexOf('/') + 1) : b.name;
  if (!(await confirmDialog({ title: 'Delete Branch', message: b.isRemote ? `Delete remote branch ${b.name}? This pushes a deletion to ${remote}.` : `Delete local branch ${b.name}?`, confirmLabel: 'Delete' }))) return;
  const svc = getService();
  try {
    await svc.exec(root, { t: 'branchDelete', name, remote });
    notify({ kind: 'success', title: 'Branch deleted', message: b.name });
  } catch (e) {
    if (e instanceof GitError && /not fully merged/i.test(e.stderr + e.message) && !b.isRemote) {
      if (await confirmDialog({ title: 'Branch Not Fully Merged', message: `${b.name} has commits that are not merged into the current branch. Delete it anyway? Those commits may be lost.`, confirmLabel: 'Force Delete' })) {
        try {
          await svc.exec(root, { t: 'branchDelete', name, force: true });
          notify({ kind: 'success', title: 'Branch deleted', message: b.name });
        } catch (e2) {
          reportGitError('Delete Branch', e2, root);
        }
      }
    } else reportGitError('Delete Branch', e, root);
  }
  await refreshAll();
}

export const mergeIntoCurrent = (ref: string): Promise<unknown> => runOp({ t: 'merge', ref }, { label: 'Merge', success: (r) => r.stdout.split('\n')[0] || `Merged ${ref} into ${curLabel()}` });
export const rebaseCurrentOnto = (ref: string): Promise<unknown> => runOp({ t: 'rebase', onto: ref }, { label: 'Rebase', success: `Rebased ${curLabel()} onto ${ref}` });

export async function checkoutAndRebase(b: BranchInfo): Promise<void> {
  const cur = currentBranchName();
  if (!cur) return;
  if (await runOp({ t: 'checkout', ref: b.name }, { label: 'Checkout' })) await rebaseCurrentOnto(cur);
}

export function compareWithCurrent(ref: string): void {
  const root = currentRoot();
  if (root) showCompareDialog(root, ref, 'HEAD', `Compare ${ref} with ${curLabel()}`);
}
export function diffWithWorkingTree(ref: string): void {
  const root = currentRoot();
  if (root) showCompareDialog(root, ref, null, `${ref} ↔ Working Tree`);
}

export async function pushBranch(b: BranchInfo): Promise<void> {
  const remote = b.upstream?.split('/')[0] ?? useGit.getState().remotes[0]?.name ?? 'origin';
  await runOp({ t: 'push', remote, branch: b.name, setUpstream: !b.upstream }, { label: 'Push', success: `Pushed ${b.name}`, viewLog: true });
}

export async function newTag(rev: string): Promise<void> {
  const name = await promptText({ title: 'New Tag', label: `Tag name (at ${shortHash(rev)})`, okLabel: 'Create', validate: (v) => validateBranchName(v, (useGit.getState().refs?.tags ?? []).map((t) => t.name)) });
  if (!name) return;
  const message = await promptText({ title: 'Tag Message', label: 'Message (leave empty for a lightweight tag)', okLabel: 'Tag', validate: () => null, initial: '' });
  if (message === null) return;
  await runOp({ t: 'tagCreate', name, rev, message: message || undefined }, { label: 'New Tag', success: `Tag ${name} created` });
}

export async function resetTo(hash: string, mode: ResetMode): Promise<void> {
  const warn = mode === 'hard' ? 'Hard reset DISCARDS all uncommitted changes and moves the branch. This cannot be undone.' : mode === 'mixed' ? 'Mixed reset moves the branch and unstages all changes (files stay as they are).' : 'Soft reset moves the branch and keeps all changes staged.';
  if (!(await confirmDialog({ title: `Reset Current Branch to ${shortHash(hash)} (${mode})`, message: warn, confirmLabel: mode === 'hard' ? 'Hard Reset' : 'Reset' }))) return;
  await runOp({ t: 'reset', hash, mode }, { label: 'Reset', success: `Branch reset (${mode}) to ${shortHash(hash)}` });
}

export async function cherryPick(hash: string): Promise<void> {
  await runOp({ t: 'cherryPick', hashes: [hash] }, { label: 'Cherry-pick', success: `Cherry-picked ${shortHash(hash)}` });
}
export async function revertCommit(hash: string): Promise<void> {
  if (await confirmDialog({ title: 'Revert Commit', message: `Create a new commit that reverts ${shortHash(hash)}?`, confirmLabel: 'Revert' })) await runOp({ t: 'revert', hash }, { label: 'Revert', success: `Reverted ${shortHash(hash)}` });
}
