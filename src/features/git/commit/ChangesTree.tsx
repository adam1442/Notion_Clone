import { useCallback, useEffect, useMemo, useRef, type Ref } from 'react';
import { executeAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { join } from '@/platform/path';
import { FileIcon } from '@/ui/icons/FileIcon';
import { showContextMenu, menuSeparator, type MenuItem } from '@/ui/menuStore';
import { VirtualTree, type TreeRowContext, type VirtualTreeHandle } from '@/ui/VirtualTree';
import { currentRoot } from '../controller';
import { openChangeDiff } from '../diffSources';
import { showHistory } from '../log/logStore';
import { deleteUntracked, rollbackChanges, runOp } from '../ops';
import { showResolveDialog } from '../dialogs/ResolveDialog';
import type { FileChange } from '../types';
import { statusColor } from '../utils';
import { useCommitUi, isChecked, type GroupBy } from './commitStore';
import { buildChangeTree, getNodeChildren, getNodeId, type CNode } from './changesModel';

interface Props {
  changes: readonly FileChange[];
  groupBy: GroupBy;
  treeRef: Ref<VirtualTreeHandle>;
  onFocusFile(c: FileChange | null): void;
}

function TriCheck({ files, unchecked, checkedU }: { files: readonly FileChange[]; unchecked: ReadonlySet<string>; checkedU: ReadonlySet<string> }) {
  const ref = useRef<HTMLInputElement>(null);
  let n = 0;
  for (const f of files) if (isChecked(f, unchecked, checkedU)) n++;
  const all = n === files.length && files.length > 0;
  const some = n > 0 && !all;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some;
  }, [some]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="git-check"
      checked={all}
      aria-label="Include in commit"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={() => useCommitUi.getState().setChecked(files, !all)}
    />
  );
}

function menuFor(files: FileChange[]): MenuItem[] {
  const root = currentRoot();
  if (!root || files.length === 0) return [];
  const first = files[0] as FileChange;
  const tracked = files.filter((f) => f.kind !== 'untracked' && f.kind !== 'ignored');
  const hasConflict = files.some((f) => f.kind === 'conflicted');
  const items: MenuItem[] = [
    { id: 'diff', label: 'Show Diff', run: () => void openChangeDiff(root, first), disabled: hasConflict },
    { id: 'xdiff', label: 'Compare with External Diff Tool…', run: () => void executeAction('externalTools.compare', { path: join(root, first.path) }), disabled: hasConflict || first.kind === 'deleted' || files.length !== 1 },
    { id: 'src', label: 'Jump to Source', run: () => void EditorService.openFile(join(root, first.path)), disabled: first.kind === 'deleted' },
  ];
  if (hasConflict) items.push({ id: 'resolve', label: 'Resolve Conflicts…', run: showResolveDialog });
  items.push(menuSeparator('s1'));
  if (tracked.length > 0) items.push({ id: 'rb', label: 'Roll Back…', icon: 'undo', shortcut: 'Ctrl+Alt+Z', run: () => void rollbackChanges(files) });
  if (files.length === 1 && first.y !== '.' && !['untracked', 'ignored', 'conflicted', 'deleted', 'added', 'renamed'].includes(first.kind)) {
    items.push({ id: 'hunks', label: 'Stage Hunks…', run: () => void import('../dialogs/HunkStageDialog').then((m) => m.showHunkStageDialog(first.path)) });
  }
  if (files.length === 1 && first.x === 'M' && first.kind !== 'conflicted') {
    items.push({ id: 'unhunks', label: 'Unstage Hunks…', run: () => void import('../dialogs/HunkStageDialog').then((m) => m.showHunkStageDialog(first.path, 'unstage')) });
  }
  if (files.some((f) => f.x === '.' || f.kind === 'untracked')) items.push({ id: 'stage', label: 'Stage (git add)', run: () => void runOp({ t: 'stage', paths: files.map((f) => f.path) }, { label: 'Stage' }) });
  if (files.some((f) => f.x !== '.' && f.kind !== 'untracked' && f.kind !== 'conflicted')) items.push({ id: 'unstage', label: 'Unstage', run: () => void runOp({ t: 'unstage', paths: files.map((f) => f.path) }, { label: 'Unstage' }) });
  items.push(
    { id: 'ign', label: 'Add to .gitignore', disabled: files.length !== 1, run: () => void runOp({ t: 'ignore', path: first.path }, { label: 'Add to .gitignore', success: `${first.path} added to .gitignore` }) },
    { id: 'del', label: 'Delete…', icon: 'trash', danger: true, disabled: !files.every((f) => f.kind === 'untracked'), run: () => void deleteUntracked(files) },
    menuSeparator('s2'),
    { id: 'hist', label: 'Show History', icon: 'history', run: () => showHistory(join(root, first.path)) },
  );
  return items;
}

/** Commit-window changes tree: tri-state checkboxes, status colors, diff on double-click, context menu. */
export function ChangesTree({ changes, groupBy, treeRef, onFocusFile }: Props) {
  const unchecked = useCommitUi((s) => s.unchecked);
  const checkedU = useCommitUi((s) => s.checkedU);
  const roots = useMemo(() => buildChangeTree(changes, groupBy), [changes, groupBy]);
  const innerRef = useRef<VirtualTreeHandle | null>(null);
  const selected = useRef<string[]>([]);
  const seen = useRef(new Set<string>());
  const byId = useMemo(() => {
    const m = new Map<string, CNode>();
    const walk = (n: CNode): void => {
      m.set(n.id, n);
      n.children?.forEach(walk);
    };
    roots.forEach(walk);
    return m;
  }, [roots]);

  // Expand groups/directories the first time they appear (new directories after a refresh open too).
  useEffect(() => {
    const fresh: string[] = [];
    byId.forEach((n, id) => {
      if (n.kind !== 'file' && !seen.current.has(id)) fresh.push(id);
      seen.current.add(id);
    });
    if (fresh.length > 0) innerRef.current?.setExpanded([...(innerRef.current.getExpanded() ?? []), ...fresh]);
  }, [byId]);

  const setRef = useCallback((h: VirtualTreeHandle | null) => {
    innerRef.current = h;
    if (typeof treeRef === 'function') treeRef(h);
    else if (treeRef) (treeRef as { current: VirtualTreeHandle | null }).current = h;
  }, [treeRef]);

  const renderRow = useCallback((ctx: TreeRowContext<CNode>) => {
    const n = ctx.node;
    const c = n.change;
    return (
      <>
        <TriCheck files={n.files} unchecked={unchecked} checkedU={checkedU} />
        {n.kind === 'file' ? <FileIcon name={n.label} /> : null}
        <span className="kk-name git-node-label" data-deco={c ? statusColor(c.kind) : n.tone} dir="auto" title={c?.path}>{n.label}</span>
        {c?.origPath && <span className="git-dim git-orig">← {c.origPath}</span>}
        {n.kind !== 'file' && <span className="git-dim git-count">{n.files.length} file{n.files.length === 1 ? '' : 's'}</span>}
      </>
    );
  }, [unchecked, checkedU]);

  return (
    <VirtualTree<CNode>
      ref={setRef}
      roots={roots}
      getId={getNodeId}
      getChildren={getNodeChildren}
      renderRow={renderRow}
      ariaLabel="Changes"
      onSelectionChange={(ids, focused) => {
        selected.current = [...ids];
        const n = focused ? byId.get(focused) : undefined;
        onFocusFile(n?.change ?? null);
      }}
      onActivate={(n) => {
        const root = currentRoot();
        if (root && n.change) void (n.change.kind === 'conflicted' ? showResolveDialog() : openChangeDiff(root, n.change));
      }}
      onContextMenu={(n, e) => {
        if (!n) return;
        const ids = selected.current.includes(n.id) ? selected.current : [n.id];
        const files = [...new Map(ids.flatMap((id) => byId.get(id)?.files ?? []).map((f) => [f.path, f])).values()];
        showContextMenu(e, menuFor(files));
      }}
    />
  );
}
