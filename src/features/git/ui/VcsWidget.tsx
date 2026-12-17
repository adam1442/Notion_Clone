import { useGit } from '../controller';
import { showCloneDialog, showInitDialog } from '../dialogs/InitCloneDialogs';
import { showMenuBelow } from '@/ui/contextMenu';
import { UiIcon } from '@/ui/icons/UiIcon';
import { openBranchesPopup } from './BranchesPopup';

function label(head: string | null, oid: string | null): string {
  return head ?? (oid ? `HEAD @ ${oid.slice(0, 7)}` : 'No commits');
}

/** Main-toolbar VCS widget (Rider style): branch name, opens the Branches popup. */
export function VcsWidget() {
  const root = useGit((s) => s.root);
  const ready = useGit((s) => s.ready);
  const head = useGit((s) => s.status?.branch.head ?? null);
  const oid = useGit((s) => s.status?.branch.oid ?? null);
  const loaded = useGit((s) => s.status !== null);
  if (!root) {
    return (
      <button id="git-vcs-widget" className="widget" aria-haspopup="menu" onClick={(e) => showMenuBelow(e.currentTarget, [
        { id: 'init', label: 'Create Git Repository…', icon: 'plus', run: showInitDialog },
        { id: 'clone', label: 'Clone Repository…', icon: 'download', run: () => showCloneDialog() },
      ])}>
        <UiIcon name="branch" size={15} />
        <span className="widget-label">{ready ? 'Version Control' : '…'}</span>
        <UiIcon name="chevron-down" size={14} />
      </button>
    );
  }
  return (
    <button id="git-vcs-widget" className="widget" aria-haspopup="menu" data-tooltip="Branches (Ctrl+Shift+`)" onClick={(e) => openBranchesPopup(e.currentTarget)}>
      <UiIcon name="branch" size={15} />
      <span className="widget-label" dir="auto">{loaded ? label(head, oid) : '…'}</span>
      <UiIcon name="chevron-down" size={14} />
    </button>
  );
}

/** Status-bar widget: branch, ahead/behind, dirty marker. */
export function GitStatusWidget() {
  const root = useGit((s) => s.root);
  const st = useGit((s) => s.status);
  const demo = useGit((s) => s.demo);
  const busy = useGit((s) => s.busy);
  if (!root || !st) return null;
  const dirty = st.changes.some((c) => c.kind !== 'ignored');
  const { ahead, behind } = st.branch;
  return (
    <button className="status-item git-sb" data-tooltip={`${demo ? 'Demo repository — ' : ''}Branch ${label(st.branch.head, st.branch.oid)}${dirty ? ' (uncommitted changes)' : ''}`} onClick={(e) => openBranchesPopup(e.currentTarget)}>
      <UiIcon name="branch" size={13} />
      <span dir="auto">{label(st.branch.head, st.branch.oid)}</span>
      {ahead > 0 && <span>↑{ahead}</span>}
      {behind > 0 && <span>↓{behind}</span>}
      {dirty && <span className="git-dirty" aria-label="uncommitted changes">●</span>}
      {busy && <span className="git-dim">{busy}…</span>}
      {demo && <span className="git-demo-tag">DEMO</span>}
    </button>
  );
}
