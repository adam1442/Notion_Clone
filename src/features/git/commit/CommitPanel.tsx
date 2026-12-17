import { useEffect, useMemo, useRef, useState } from 'react';
import { DiffView } from '@/features/editor/ui/DiffView';
import type { DiffSide } from '@/features/editor/service/diffStore';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { IconButton } from '@/ui/IconButton';
import { showMenuBelow } from '@/ui/contextMenu';
import type { VirtualTreeHandle } from '@/ui/VirtualTree';
import { getService, refreshAll, selectRoot, useGit } from '../controller';
import { Select } from '@/ui/Select';
import { sidesForRevisions } from '../diffSources';
import { showResolveDialog } from '../dialogs/ResolveDialog';
import { commitChanges, getMessageHistory, rollbackChanges, runOp } from '../ops';
import { getGitSettings, useGitSetting } from '../settings';
import type { FileChange } from '../types';
import { NoRepoView } from '../ui/NoRepoView';
import { ChangesTree } from './ChangesTree';
import { buildChangeTree, expandableIds } from './changesModel';
import { isChecked, useCommitUi } from './commitStore';

function Preview({ change }: { change: FileChange | null }) {
  const root = useGit((s) => s.root);
  const [sides, setSides] = useState<{ left: DiffSide; right: DiffSide } | null>(null);
  useEffect(() => {
    if (!root || !change || change.kind === 'conflicted') return setSides(null);
    const status = change.kind === 'untracked' || change.kind === 'added' ? 'A' : change.kind === 'deleted' ? 'D' : 'M';
    let live = true;
    void sidesForRevisions(root, 'HEAD', null, { path: change.path, origPath: change.origPath, status }).then((s) => live && setSides(s));
    return () => {
      live = false;
    };
  }, [root, change]);
  return <div className="git-preview">{sides ? <DiffView left={sides.left} right={sides.right} sideBySide={false} ignoreWhitespace={false} /> : <div className="git-dim pad">Select a file to preview its changes</div>}</div>;
}

/** Rider-style Commit tool window. */
export default function CommitPanel() {
  const ready = useGit((s) => s.ready);
  const root = useGit((s) => s.root);
  const status = useGit((s) => s.status);
  const op = useGit((s) => s.op);
  const demo = useGit((s) => s.demo);
  const roots = useGit((s) => s.roots);
  const busy = useGit((s) => s.busy);
  const ui = useCommitUi();
  const maxCol = useGitSetting('commitMessageMaxCol');
  const runHooks = useGitSetting('runHooks');
  const [focus, setFocus] = useState<FileChange | null>(null);
  const tree = useRef<VirtualTreeHandle | null>(null);
  const changes = useMemo(() => (status?.changes ?? []).filter((c) => c.kind !== 'ignored'), [status]);

  useEffect(() => {
    useCommitUi.setState({ signoff: getGitSettings().signOffDefault });
  }, []);

  const included = useMemo(() => changes.filter((c) => isChecked(c, ui.unchecked, ui.checkedU)), [changes, ui.unchecked, ui.checkedU]);
  const tracked = changes.filter((c) => c.kind !== 'untracked');
  const hasConflictIncluded = included.some((c) => c.kind === 'conflicted');
  const conflicts = changes.filter((c) => c.kind === 'conflicted').length;
  const canCommit = !busy && !hasConflictIncluded && ui.message.trim().length > 0 && (included.length > 0 || ui.amend);
  const first = ui.message.split('\n')[0] ?? '';

  const paths = (): string[] => [...new Set(included.flatMap((c) => (c.origPath ? [c.path, c.origPath] : [c.path])))];
  const doCommit = async (push: boolean): Promise<void> => {
    const ok = await commitChanges({ message: ui.message.trim(), paths: paths(), amend: ui.amend, signoff: ui.signoff, includeAll: tracked.every((c) => isChecked(c, ui.unchecked, ui.checkedU)), push });
    if (ok) useCommitUi.getState().reset();
  };

  const toggleAmend = async (v: boolean): Promise<void> => {
    ui.setAmend(v);
    if (v && !ui.message.trim() && root) {
      const [c] = await getService().log(root, { limit: 1, skip: 0 });
      if (c) ui.setMessage(c.body ? `${c.subject}\n\n${c.body}` : c.subject);
    }
  };

  if (!ready) return <div className="git-dim pad">Looking for a Git repository…</div>;
  if (!root) return <NoRepoView />;

  return (
    <div className="git-commit">
      {demo && <div className="git-banner demo">Demo repository (browser preview)</div>}
      {op.kind && (
        <div className="git-banner warn">
          {op.kind === 'merge' ? 'Merging' : op.kind === 'rebase' ? 'Rebasing' : op.kind === 'cherry-pick' ? 'Cherry-picking' : 'Reverting'} — {conflicts} conflict{conflicts === 1 ? '' : 's'}
          <Button onClick={showResolveDialog}>Resolve…</Button>
        </div>
      )}
      {roots.length > 1 && <div className="git-banner">Git root: <Select options={roots.map((r) => ({ value: r, label: r }))} value={root} onChange={selectRoot} /></div>}
      <div className="git-toolbar">
        <IconButton icon="refresh" size="sm" title="Refresh" onClick={() => void refreshAll()} />
        <IconButton icon="undo" size="sm" title="Roll Back…" shortcut="Ctrl+Alt+Z" disabled={!focus} onClick={() => focus && void rollbackChanges([focus])} />
        <IconButton icon="structure" size="sm" title={`Group By: ${ui.groupBy === 'directory' ? 'Directory' : 'None'}`} onClick={(e) => showMenuBelow(e.currentTarget, [
          { id: 'd', label: 'Directory', checked: ui.groupBy === 'directory', run: () => ui.setGroupBy('directory') },
          { id: 'n', label: 'None (flat list)', checked: ui.groupBy === 'none', run: () => ui.setGroupBy('none') },
        ])} />
        <IconButton icon="expand-all" size="sm" title="Expand All" onClick={() => tree.current?.setExpanded(expandableIds(buildChangeTree(changes, ui.groupBy)))} />
        <IconButton icon="collapse-all" size="sm" title="Collapse All" onClick={() => tree.current?.collapseAll()} />
        <IconButton icon="eye" size="sm" title="Show Diff Preview" active={ui.preview} onClick={() => ui.setPreview(!ui.preview)} />
        <span className="git-spacer" />
        <span className="git-dim">{status ? `${included.length}/${changes.length} files${status.truncated ? ` (showing ${changes.length} of ${status.totalCount})` : ''}` : ''}</span>
      </div>
      {status?.truncated && <div className="git-banner warn">Only the first {changes.length} of {status.totalCount} changes are shown.</div>}
      {status?.untrackedHidden && <div className="git-banner">Untracked files are hidden (status mode: uno).</div>}
      <div className="git-tree-wrap">
        <ChangesTree changes={changes} groupBy={ui.groupBy} treeRef={tree} onFocusFile={setFocus} />
        {changes.length === 0 && <div className="git-dim pad">No changes. Working tree clean.</div>}
      </div>
      {ui.preview && <Preview change={focus} />}
      <div className="git-msg">
        <div className="git-msg-box" style={{ ['--maxcol' as string]: maxCol }}>
          <textarea
            className="git-msg-input"
            dir="auto"
            rows={4}
            value={ui.message}
            placeholder="Commit message"
            aria-label="Commit message"
            onChange={(e) => ui.setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canCommit) void doCommit(false);
            }}
          />
          <div className="git-msg-guide" aria-hidden />
          <IconButton className="git-msg-hist" icon="history" size="sm" title="Commit Message History" onClick={async (e) => {
            const el = e.currentTarget;
            const h = await getMessageHistory();
            showMenuBelow(el, h.length ? h.map((m, i) => ({ id: String(i), label: m.split('\n')[0]?.slice(0, 80) || '(empty)', run: () => ui.setMessage(m) })) : [{ id: 'none', label: 'No history yet', disabled: true }]);
          }} />
        </div>
        <div className={`git-dim git-msg-count${first.length > maxCol ? ' over' : ''}`}>{first.length}/{maxCol}</div>
      </div>
      <div className="git-options">
        <Checkbox checked={ui.amend} onChange={(v) => void toggleAmend(v)} label="Amend" />
        <Checkbox checked={ui.signoff} onChange={ui.setSignoff} label="Sign-off" />
        <Checkbox checked={runHooks} onChange={(v) => void import('@/state/settings.store').then((m) => m.useSettings.getState().setValue('git.runHooks', v))} label="Run Git hooks" />
      </div>
      <div className="git-actions">
        <Button variant="primary" disabled={!canCommit} onClick={() => void doCommit(false)}>{ui.amend ? 'Amend Commit' : 'Commit'}</Button>
        <Button disabled={!canCommit} onClick={() => void doCommit(true)}>Commit and Push…</Button>
        <span className="git-spacer" />
        {busy && <span className="git-dim">{busy}…</span>}
        {op.kind === 'merge' && <Button onClick={() => void runOp({ t: 'mergeAbort' }, { label: 'Abort merge', success: 'Merge aborted' })}>Abort Merge</Button>}
      </div>
    </div>
  );
}
