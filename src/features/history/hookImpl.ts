import { platformReady } from '@/app/services';
import { listDocs } from '@/features/editor/service/documents';
import { isUnder, join } from '@/platform/path';
import { historyConfig } from './settings';
import { currentBytes, isIgnoredPath, markDeleted, recentChanges, snapshotBytes, snapshotPaths } from './service';

const MAX_WALK = 1500;
/** Git operations that can overwrite or move working-tree content. */
const RISKY_GIT = new Set(['discard', 'checkout', 'merge', 'rebase', 'cherryPick', 'revert', 'reset', 'pull', 'stashPush', 'stashApply', 'stashPop', 'resolve']);

async function walk(path: string, out: string[]): Promise<void> {
  if (out.length >= MAX_WALK || isIgnoredPath(path)) return;
  const fs = (await platformReady).fs;
  const st = await fs.stat(path);
  if (!st) return;
  if (st.kind === 'file') { out.push(path); return; }
  if (st.kind !== 'dir') return;
  for (const e of await fs.readDir(path)) await walk(e.path, out);
}

export async function beforeDelete(paths: string[]): Promise<void> {
  if (!historyConfig().enabled) return;
  for (const p of paths) {
    const files: string[] = [];
    await walk(p, files);
    for (const f of files) {
      const bytes = await currentBytes(f);
      if (bytes) await snapshotBytes(f, bytes, { event: 'delete', label: 'Before delete', urgent: true });
      await markDeleted(f, 'Deleted in Explorer');
    }
    for (const e of await recentChanges(p, 5000)) if (!e.deleted) await markDeleted(e.path, 'Deleted in Explorer');
  }
}

export async function afterMove(oldPath: string, newPath: string): Promise<void> {
  if (!historyConfig().enabled) return;
  const st = await (await platformReady).fs.stat(newPath);
  if (st?.kind === 'file') {
    const bytes = await currentBytes(newPath);
    if (bytes) await snapshotBytes(newPath, bytes, { event: 'external', label: `Moved from ${oldPath}` });
    await markDeleted(oldPath, `Moved to ${newPath}`);
  } else if (st?.kind === 'dir') {
    for (const e of await recentChanges(oldPath, 5000)) if (!e.deleted) await markDeleted(e.path, `Folder moved to ${newPath}`);
  }
}

export async function beforeGit(root: string, opType: string): Promise<void> {
  if (!RISKY_GIT.has(opType) || !historyConfig().enabled) return;
  const { useGit } = await import('@/features/git/controller');
  const changes = useGit.getState().status?.changes ?? [];
  const paths = changes.filter((c) => c.kind !== 'deleted' && c.kind !== 'ignored').slice(0, 400).map((c) => join(root, c.path));
  for (const d of listDocs()) if (isUnder(root, d.path)) paths.push(d.path);
  await snapshotPaths(paths, 'before', { label: `Before git ${opType}`, urgent: true });
}
