import type { GitOp } from '../types';

export interface OpPlan {
  args: string[];
  /** Network operation (longer timeout, auth detection). */
  network?: boolean;
  /** May stop with conflicts instead of failing. */
  mergeLike?: boolean;
  /** Extra args run after the main one (e.g. `push --tags`). */
  timeoutMs?: number;
}

const rs = (paths: string[]): string[] => ['--', ...paths];

/** Maps a simple op to git arguments. `commit`, `discard`, `ignore`, `stage` need multi-step flows (see CliGitService). */
export function planOp(op: GitOp): OpPlan | null {
  switch (op.t) {
    case 'unstage':
      return { args: ['reset', '-q', 'HEAD', ...rs(op.paths)] };
    case 'checkout':
      if (op.create) return { args: ['checkout', '-b', op.ref, ...(op.start ? [op.start] : [])] };
      return { args: ['checkout', ...(op.detach ? ['--detach'] : []), op.ref], timeoutMs: 300_000 };
    case 'branchRename':
      return { args: ['branch', '-m', op.from, op.to] };
    case 'branchDelete':
      if (op.remote) return { args: ['push', op.remote, '--delete', op.name], network: true };
      return { args: ['branch', op.force ? '-D' : '-d', op.name] };
    case 'merge':
      return { args: ['merge', '--no-edit', ...(op.noFf ? ['--no-ff'] : []), op.ref], mergeLike: true };
    case 'mergeAbort':
      return { args: ['merge', '--abort'] };
    case 'rebase':
      return { args: ['rebase', op.onto], mergeLike: true };
    case 'rebaseContinue':
      return { args: ['rebase', '--continue'], mergeLike: true };
    case 'rebaseAbort':
      return { args: ['rebase', '--abort'] };
    case 'cherryPick':
      return { args: ['cherry-pick', ...op.hashes], mergeLike: true };
    case 'cherryPickAbort':
      return { args: ['cherry-pick', '--abort'] };
    case 'revert':
      return { args: ['revert', '--no-edit', op.hash], mergeLike: true };
    case 'reset':
      return { args: ['reset', `--${op.mode}`, op.hash] };
    case 'fetch':
      return { args: ['fetch', '--progress', ...(op.prune ? ['--prune'] : []), ...(op.remote ? [op.remote] : ['--all'])], network: true };
    case 'pull':
      return { args: ['pull', '--no-edit', op.strategy === 'rebase' ? '--rebase' : op.strategy === 'ff-only' ? '--ff-only' : '--no-rebase'], network: true, mergeLike: true };
    case 'push': {
      const a = ['push', '--progress'];
      if (op.setUpstream) a.push('--set-upstream');
      if (op.forceWithLease) a.push('--force-with-lease');
      if (op.tags) a.push('--tags');
      if (op.remote) a.push(op.remote);
      if (op.branch) a.push(op.branch);
      return { args: a, network: true };
    }
    case 'tagDelete':
      return { args: ['tag', '-d', op.name] };
    case 'stashPush':
      return { args: ['stash', 'push', ...(op.includeUntracked ? ['--include-untracked'] : []), '-m', op.message || 'WIP'] };
    case 'stashApply':
      return { args: ['stash', 'apply', `stash@{${op.index}}`], mergeLike: true };
    case 'stashPop':
      return { args: ['stash', 'pop', `stash@{${op.index}}`], mergeLike: true };
    case 'stashDrop':
      return { args: ['stash', 'drop', `stash@{${op.index}}`] };
    case 'resolve':
      return { args: ['checkout', `--${op.side}`, '--', op.path] };
    case 'remoteAdd':
      return { args: ['remote', 'add', op.name, op.url] };
    case 'remoteRemove':
      return { args: ['remote', 'remove', op.name] };
    default:
      return null;
  }
}
