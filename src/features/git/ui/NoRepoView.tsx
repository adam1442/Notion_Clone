import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { showCloneDialog, showInitDialog } from '../dialogs/InitCloneDialogs';

/** Shown in the Commit/Git windows when the workspace is not inside a repository. */
export function NoRepoView() {
  const hasWorkspace = useWorkspace((s) => s.kind !== 'none');
  return (
    <div className="git-norepo">
      <p>{hasWorkspace ? 'This project is not under version control.' : 'No project is open.'}</p>
      <Button variant="primary" disabled={!hasWorkspace} onClick={showInitDialog}>Create Git Repository…</Button>
      <Button onClick={() => showCloneDialog()}>Clone Repository…</Button>
    </div>
  );
}
