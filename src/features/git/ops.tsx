import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { terminals, getPty } from '@/features/terminal/terminalStore';
import { confirmDialog, showDialog } from '@/features/project/dialogs';
import { currentRoot, getService, gitEvents, refreshAll, useGit } from './controller';
import { IdentityDialog } from './dialogs/IdentityDialog';
import { PushDialog, type PushChoice } from './dialogs/PushDialog';
import { showGitWindow, useLogUi } from './log/logStore';
import { getGitSettings } from './settings';
import { GitError, type FileChange, type GitOp, type OpResult } from './types';
import { quoteForShell } from './utils';

/** Opens a terminal at the repo and types the command (lets Git Credential Manager prompt interactively). */
export async function openInTerminal(root: string, command: string): Promise<void> {
  const id = await terminals.openAt(root);
  if (id) setTimeout(() => getPty(id)?.write(`${command}\r`), 700);
}

export function reportGitError(label: string, e: unknown, root?: string): void {
  if (e instanceof Error && e.message === 'Cancelled') return;
  const err = e instanceof GitError ? e : null;
  const actions = [{ label: 'Show Console', run: () => showGitWindow('console') }];
  if (err?.auth && root && err.command) actions.unshift({ label: 'Retry in Terminal', run: () => void openInTerminal(root, err.command.replace(/^git /, 'git ').split(' ').map((p, i) => (i === 0 ? p : quoteForShell(p))).join(' ')) });
  notify({ kind: 'error', title: `${label} failed`, message: (err?.stderr.trim() || (e instanceof Error ? e.message : String(e))).slice(0, 700), actions, timeoutMs: 12000 });
}

export interface RunOptions {
  label: string;
  success?: string | ((r: OpResult) => string);
  /** Adds a “View Log” action to the success toast. */
  viewLog?: boolean;
  quietErrors?: boolean;
}

/** Runs a mutating op through the active service: busy flag, toasts, conflict hand-off, refresh. Returns null on failure. */
export async function runOp(op: GitOp, o: RunOptions): Promise<OpResult | null> {
  const root = currentRoot();
  if (!root) return null;
  useGit.setState({ busy: o.label });
  try {
    const r = await getService().exec(root, op);
    if (r.conflicts) {
      notify({ kind: 'warning', title: `${o.label}: conflicts`, message: 'Resolve the conflicts, then continue or abort the operation.', actions: [{ label: 'Resolve…', run: () => void openResolve() }], timeoutMs: 10000 });
    } else if (o.success) {
      const msg = typeof o.success === 'function' ? o.success(r) : o.success;
      notify({ kind: 'success', title: o.label, message: msg, actions: o.viewLog ? [{ label: 'View Log', run: () => showGitWindow('log') }] : undefined });
    }
    return r;
  } catch (e) {
    if (!o.quietErrors) reportGitError(o.label, e, root);
    return null;
  } finally {
    useGit.setState({ busy: null });
    await refreshAll();
    useLogUi.getState().bump();
  }
}

async function openResolve(): Promise<void> {
  const m = await import('./dialogs/ResolveDialog');
  m.showResolveDialog();
}
export { openResolve };

/* ───────── commit message history (last 20) ───────── */
const HIST_KEY = 'git.messageHistory';
export async function getMessageHistory(): Promise<string[]> {
  return (await platform().store.get<string[]>(HIST_KEY)) ?? [];
}
export async function pushMessageHistory(msg: string): Promise<void> {
  const h = (await getMessageHistory()).filter((m) => m !== msg);
  await platform().store.set(HIST_KEY, [msg, ...h].slice(0, 20));
}

export async function ensureIdentity(root: string): Promise<boolean> {
  const svc = getService();
  const [n, e] = await Promise.all([svc.getConfig(root, 'user.name'), svc.getConfig(root, 'user.email')]);
  if (n && e) return true;
  const r = await showDialog<{ name: string; email: string; global: boolean } | null>((close) => <IdentityDialog name={n ?? ''} email={e ?? ''} close={close} />);
  if (!r) return false;
  await svc.setConfig(root, 'user.name', r.name, r.global);
  await svc.setConfig(root, 'user.email', r.email, r.global);
  return true;
}

export interface CommitRequest {
  message: string;
  paths: string[];
  amend: boolean;
  signoff: boolean;
  includeAll: boolean;
  push: boolean;
}

export async function commitChanges(c: CommitRequest): Promise<boolean> {
  const root = currentRoot();
  if (!root) return false;
  if (!(await ensureIdentity(root))) return false;
  const s = getGitSettings();
  const r = await runOp(
    { t: 'commit', message: c.message, paths: c.paths, amend: c.amend, signoff: c.signoff, noVerify: !s.runHooks, includeAll: c.includeAll },
    { label: c.amend ? 'Amend commit' : 'Commit', success: (x) => x.stdout.split('\n')[0] || 'Committed' },
  );
  if (!r) return false;
  void pushMessageHistory(c.message);
  gitEvents.head.fire();
  if (c.push) await pushCurrent();
  return true;
}

export async function fetchAll(): Promise<void> {
  await runOp({ t: 'fetch', prune: true }, { label: 'Fetch', success: 'Fetched all remotes' });
}

export async function pullProject(strategy = getGitSettings().pullStrategy): Promise<void> {
  if (getGitSettings().updateBehavior === 'fetch-only') return fetchAll();
  await runOp({ t: 'pull', strategy }, { label: 'Update Project', success: (r) => r.stdout.split('\n').find((l) => l.trim()) ?? 'Up to date', viewLog: true });
}

export async function pushCurrent(): Promise<void> {
  const root = currentRoot();
  if (!root) return;
  const st = useGit.getState();
  const choice = await showDialog<PushChoice | null>((close) => (
    <PushDialog root={root} branch={st.status?.branch.head ?? 'HEAD'} upstream={st.status?.branch.upstream} remotes={st.remotes.map((r) => r.name)} close={close} />
  ));
  if (!choice) return;
  await runOp({ t: 'push', remote: choice.remote, branch: choice.branch, setUpstream: choice.setUpstream, forceWithLease: choice.forceWithLease, tags: choice.tags }, { label: 'Push', success: 'Pushed successfully', viewLog: true });
}

export async function rollbackChanges(changes: FileChange[]): Promise<void> {
  const rollable = changes.filter((c) => c.kind !== 'untracked' && c.kind !== 'ignored');
  if (rollable.length === 0) return;
  const ok = await confirmDialog({ title: 'Roll Back Changes', message: `Discard local changes in ${rollable.length} file${rollable.length > 1 ? 's' : ''}? This cannot be undone.`, confirmLabel: 'Roll Back' });
  if (!ok) return;
  const tracked: string[] = [];
  const untracked: string[] = [];
  const unstage: string[] = [];
  for (const c of rollable) {
    if (c.kind === 'conflicted') continue;
    if (c.x === 'A' && c.kind !== 'renamed') unstage.push(c.path);
    else if (c.kind === 'renamed' && c.origPath) {
      unstage.push(c.path, c.origPath);
      tracked.push(c.origPath);
      untracked.push(c.path);
    } else tracked.push(c.path);
  }
  if (unstage.length) await runOp({ t: 'unstage', paths: unstage }, { label: 'Roll Back', quietErrors: true });
  await runOp({ t: 'discard', tracked, untracked }, { label: 'Roll Back', success: 'Changes rolled back' });
}

export async function deleteUntracked(changes: FileChange[]): Promise<void> {
  const paths = changes.filter((c) => c.kind === 'untracked').map((c) => c.path);
  if (paths.length === 0) return;
  if (!(await confirmDialog({ title: 'Delete Files', message: `Permanently delete ${paths.length} untracked file${paths.length > 1 ? 's' : ''}?`, confirmLabel: 'Delete' }))) return;
  await runOp({ t: 'discard', tracked: [], untracked: paths }, { label: 'Delete', success: 'Deleted' });
}
