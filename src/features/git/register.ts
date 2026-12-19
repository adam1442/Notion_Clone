import { registerAction, executeAction } from '@/actions/registry';
import { showRemotesDialog } from './dialogs/RemotesDialog';
import { EditorService } from '@/features/editor/service/EditorService';
import { useGroups } from '@/features/editor/service/groupsStore';
import { platform } from '@/app/services';
import { toolWindows } from '@/shell/toolWindows';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { relPath } from './utils';
import { startGit, currentRoot, useGit, refreshAll } from './controller';
import { registerGitDecorations } from './decorations';
import { registerEditorIntegration } from './editor/register';
import { compareFileWithRevision, compareWithClipboard, compareWithDiskVersion } from './diffSources';
import { buildPatch, collectPatchFiles } from './patch';
import { showCompareDialog } from './dialogs/CompareDialog';
import { showCloneDialog, showInitDialog } from './dialogs/InitCloneDialogs';
import { showResolveDialog } from './dialogs/ResolveDialog';
import { showHistory } from './log/logStore';
import { fetchAll, pullProject, pushCurrent, rollbackChanges, runOp } from './ops';
import { newBranch } from './branchActions';
import { toggleBlameForActiveEditor } from './editor/blame';
import { openBranchesPopup } from './ui/BranchesPopup';
import { GitStatusWidget } from './ui/VcsWidget';
import { promptText } from './ui/prompts';
import './git.css';

export { GIT_SETTING_DEFS } from './settings';

toolWindows.register({
  id: 'git-commit', category: 'Version Control', defaultVisible: true, description: 'Stage changes and commit.', title: 'Commit', icon: 'commit', anchor: 'left', stripeGroup: 'top', defaultSize: 340, shortcutIndex: 0,
  component: () => import('./commit/CommitPanel'),
  headerActions: [{ id: 'refresh', title: 'Refresh', icon: 'refresh', run: () => void refreshAll() }],
});
toolWindows.register({
  id: 'git-log', category: 'Version Control', defaultVisible: true, description: 'History, branches and the Git console.', title: 'Git', icon: 'branch', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 320, shortcutIndex: 9,
  component: () => import('./log/GitPanel'),
  headerActions: [{ id: 'fetch', title: 'Fetch All Remotes', icon: 'download', run: () => void fetchAll() }],
});
statusBarWidgets.register({ id: 'git', title: 'Git Branch', align: 'left', priority: 20, component: GitStatusWidget });

registerGitDecorations();
registerEditorIntegration();
EditorService.registerCompareHandler((p) => void compareWithDiskVersion(p));
startGit();

const needRepo = (): string | null => {
  const r = currentRoot();
  if (!r) notify({ kind: 'info', title: 'Git', message: 'This project is not under version control. Use VCS ▸ Create Git Repository.', timeoutMs: 3500 });
  return r;
};
const pathArg = (a: unknown): string | null => (a && typeof a === 'object' && typeof (a as { path?: unknown }).path === 'string' ? (a as { path: string }).path : null);
const activePath = (): string | null => {
  const g = useGroups.getState();
  return g.groups[g.focused]?.active ?? null;
};
const target = (a: unknown): string | null => pathArg(a) ?? activePath();

registerAction({ id: 'git.branches', title: 'Git Branches…', category: 'Git', defaultKeys: ['Alt+Backquote', 'Ctrl+Shift+Backquote'], run: () => openBranchesPopup() });
registerAction({ id: 'git.commitWindow', title: 'Commit', category: 'Git', defaultKeys: ['Ctrl+K'], run: () => useLayout.getState().toggleToolWindow('git-commit') });
registerAction({ id: 'git.update', title: 'Update Project (Pull)', category: 'Git', defaultKeys: ['Ctrl+T'], run: () => void (needRepo() && pullProject()) });
registerAction({ id: 'git.push', title: 'Push…', category: 'Git', defaultKeys: ['Ctrl+Shift+K'], run: () => void (needRepo() && pushCurrent()) });
registerAction({ id: 'git.fetch', title: 'Fetch', category: 'Git', run: () => void (needRepo() && fetchAll()) });
registerAction({ id: 'git.newBranch', title: 'New Branch…', category: 'Git', defaultKeys: ['Ctrl+Alt+N'], run: () => void (needRepo() && newBranch()) });
registerAction({ id: 'git.manageRemotes', title: 'Manage Remotes…', category: 'Git', run: () => showRemotesDialog() });
registerAction({ id: 'git.stageHunks', title: 'Stage Hunks…', category: 'Git', run: () => void stageHunksOfActiveFile() });
registerAction({ id: 'git.compareClipboard', title: 'Compare with Clipboard', category: 'Git', run: () => void compareWithClipboard() });

/** Opens the hunk picker for the file in the active editor (must be a modified tracked file). */
async function stageHunksOfActiveFile(): Promise<void> {
  const root = needRepo();
  const abs = EditorService.activePath;
  if (!root || !abs) { notify({ kind: 'info', title: 'Stage Hunks', message: 'Open a modified file in the editor first.', timeoutMs: 3000 }); return; }
  const rel = relPath(root, abs);
  const change = useGit.getState().status?.changes.find((c) => c.path === rel);
  if (!change || change.y === '.' || ['untracked', 'conflicted', 'deleted', 'added', 'renamed'].includes(change.kind)) {
    notify({ kind: 'info', title: 'Stage Hunks', message: 'The active file has no unstaged changes to a tracked file.', timeoutMs: 3500 });
    return;
  }
  (await import('./dialogs/HunkStageDialog')).showHunkStageDialog(rel);
}

/** Patch of every uncommitted change (HEAD ↔ working tree, text files). `mode` = save to a file or copy to the clipboard. */
async function createPatch(mode: 'save' | 'copy'): Promise<void> {
  const root = needRepo();
  if (!root) return;
  const changes = (useGit.getState().status?.changes ?? []).filter((c) => c.kind !== 'ignored');
  if (changes.length === 0) { notify({ kind: 'info', title: 'Create Patch', message: 'There are no uncommitted changes.', timeoutMs: 3000 }); return; }
  try {
    const { files, skipped } = await collectPatchFiles(root, changes);
    const patch = buildPatch(files);
    if (!patch) { notify({ kind: 'info', title: 'Create Patch', message: 'The changes contain nothing that can be written as a text patch.', timeoutMs: 3500 }); return; }
    const note = skipped.length ? ` ${skipped.length} binary/conflicted file(s) skipped.` : '';
    if (mode === 'copy') {
      await writeClipboard(patch);
      notify({ kind: 'success', title: 'Patch copied', message: `${files.length} file(s), ${patch.split('\n').length - 1} lines.${note}`, timeoutMs: 4000 });
      return;
    }
    const dest = await platform().dialog.saveAs({ defaultPath: 'changes.patch' });
    if (!dest) return;
    await platform().fs.writeBytes(dest, new TextEncoder().encode(patch), { atomic: true });
    notify({ kind: 'success', title: 'Patch saved', message: `${dest} — ${files.length} file(s).${note}`, timeoutMs: 5000 });
  } catch (e) {
    notify({ kind: 'error', title: 'Create Patch failed', message: e instanceof Error ? e.message : String(e) });
  }
}
registerAction({ id: 'git.createPatch', title: 'Create Patch…', category: 'Git', run: () => void createPatch('save') });
registerAction({ id: 'git.copyPatch', title: 'Copy Patch to Clipboard', category: 'Git', run: () => void createPatch('copy') });
registerAction({ id: 'git.init', title: 'Create Git Repository…', category: 'Git', run: showInitDialog });
registerAction({ id: 'git.clone', title: 'Clone Repository…', category: 'Git', run: () => showCloneDialog() });
registerAction({ id: 'git.resolveConflicts', title: 'Resolve Conflicts…', category: 'Git', run: showResolveDialog });
registerAction({
  id: 'git.rollbackPath', title: 'Roll Back…', category: 'Git', defaultKeys: ['Ctrl+Alt+Z'],
  run: (ctx) => {
    const p = target(ctx.args);
    const root = needRepo();
    const c = p && root ? useGit.getState().status?.changes.find((x) => x.path === relPath(root, p)) : undefined;
    if (c) void rollbackChanges([c]);
    else notify({ kind: 'info', title: 'Roll Back', message: 'No local changes in this file.', timeoutMs: 2500 });
  },
});
registerAction({ id: 'git.addPath', title: 'Git Add', category: 'Git', run: (ctx) => { const p = target(ctx.args); const r = needRepo(); if (p && r) void runOp({ t: 'stage', paths: [relPath(r, p)] }, { label: 'Add', success: 'Added to the index' }); } });
registerAction({ id: 'git.historyPath', title: 'Show History', category: 'Git', run: (ctx) => { const p = target(ctx.args); if (p && needRepo()) showHistory(p); } });
registerAction({
  id: 'git.historySelection', title: 'Show History for Selection', category: 'Git',
  run: () => {
    const g = useGroups.getState();
    const ed = EditorService.getEditorForGroup(g.focused);
    const sel = ed?.getSelection();
    const p = activePath();
    if (p && sel && needRepo()) showHistory(p, { start: sel.startLineNumber, end: Math.max(sel.startLineNumber, sel.endLineNumber) });
  },
});
registerAction({
  id: 'git.annotate', title: 'Annotate with Git Blame', category: 'Git',
  run: () => {
    if (!needRepo()) return;
    if (!toggleBlameForActiveEditor()) notify({ kind: 'info', title: 'Annotate', message: 'Open a file in the editor first.', timeoutMs: 2500 });
  },
});
registerAction({
  id: 'git.annotatePath', title: 'Annotate', category: 'Git',
  run: async (ctx) => {
    const p = pathArg(ctx.args);
    if (p) await EditorService.openFile(p);
    void executeAction('git.annotate');
  },
});
registerAction({
  id: 'diff.compareWith', title: 'Compare with Branch or Revision…', category: 'Git',
  run: async (ctx) => {
    const p = target(ctx.args);
    const root = needRepo();
    if (!p || !root) return;
    const rev = await promptText({ title: 'Compare with Branch or Revision', label: 'Branch, tag or commit', initial: useGit.getState().status?.branch.head ? `origin/${useGit.getState().status?.branch.head ?? ''}` : 'HEAD', okLabel: 'Compare' });
    if (!rev) return;
    const st = await platform().fs.stat(p);
    if (st?.kind === 'dir') showCompareDialog(root, rev, null, `${rev} ↔ ${relPath(root, p)}`, relPath(root, p));
    else await compareFileWithRevision(root, p, rev);
  },
});

import { registerSettings } from '@/features/settings/registry';
import { adaptLegacy } from '@/features/settings/adapters';
import { GIT_SETTING_DEFS } from './settings';
import { writeClipboard } from '@/ui/clipboard';
registerSettings(adaptLegacy(GIT_SETTING_DEFS));
