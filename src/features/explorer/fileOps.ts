import { useBookmarks } from '@/features/bookmarks/store';
import { historyHooks } from '@/features/history/hooks';
/** File-system operations used by the Explorer (rename / move / copy with "Copy of …" / merge / delete) + open-tab retargeting. */
import { platformReady } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { basename, dirname, extname, fromFileUri, isUnder, join, normalizeKey } from '@/platform/path';
import { syncLegacyProjects } from '../project/legacySync';
import { useBreakpoints } from '../debug/breakpoints';

const exists = async (p: string): Promise<boolean> => !!(await (await platformReady).fs.stat(p));

/** `Copy of Foo.cs`, `Copy of Foo (2).cs`, … (extension stays last; folders have none). */
export async function uniqueCopyName(destDir: string, name: string, isDir: boolean): Promise<string> {
  const ext = isDir ? '' : extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 1; i < 1000; i++) {
    const candidate = `Copy of ${base}${i > 1 ? ` (${i})` : ''}${ext}`;
    if (!(await exists(join(destDir, candidate)))) return candidate;
  }
  throw new Error('Could not find a free name');
}

export function retargetOpenTabs(oldPath: string, newPath: string): void {
  for (const m of EditorService.listOpenModels()) {
    const p = fromFileUri(m.uri.toString());
    if (isUnder(oldPath, p, true)) EditorService.renameFile(p, newPath + p.slice(oldPath.length));
  }
}

export async function copyEntry(src: string, destDir: string): Promise<string> {
  const fs = (await platformReady).fs;
  const st = await fs.stat(src);
  if (!st) throw new Error(`${basename(src)} no longer exists`);
  const isDir = st.kind === 'dir';
  if (isDir && isUnder(src, destDir, true)) throw new Error('Cannot copy a folder into itself');
  let target = join(destDir, basename(src));
  const taken = await exists(target);
  if (!taken) {
    await fs.copy(src, target);
    return target;
  }
  if (!isDir || normalizeKey(target) === normalizeKey(src)) {
    target = join(destDir, await uniqueCopyName(destDir, basename(src), isDir));
    await fs.copy(src, target);
    return target;
  }
  for (const child of await fs.readDir(src)) await copyEntry(child.path, target); // merge folders
  return target;
}

export async function moveEntry(src: string, destDir: string): Promise<string> {
  const fs = (await platformReady).fs;
  const st = await fs.stat(src);
  if (!st) throw new Error(`${basename(src)} no longer exists`);
  const target = join(destDir, basename(src));
  if (normalizeKey(dirname(src)) === normalizeKey(destDir)) return src;
  if (st.kind === 'dir' && isUnder(src, destDir, true)) throw new Error('Cannot move a folder into itself');
  const targetStat = await fs.stat(target);
  if (!targetStat) {
    await fs.rename(src, target);
    retargetOpenTabs(src, target);
    useBreakpoints.getState().renamePath(src, target);
    useBookmarks.getState().renamePath(src, target);
    await syncLegacyProjects(src, target);
    void historyHooks.afterMove(src, target);
    return target;
  }
  if (st.kind !== 'dir' || targetStat.kind !== 'dir') throw new Error(`“${basename(src)}” already exists in the destination`);
  for (const child of await fs.readDir(src)) await moveEntry(child.path, target); // merge
  await fs.remove(src, { recursive: true });
  return target;
}

export async function renameEntry(src: string, newName: string): Promise<string> {
  const fs = (await platformReady).fs;
  const target = join(dirname(src), newName);
  if (normalizeKey(target) !== normalizeKey(src) && (await exists(target))) throw new Error(`“${newName}” already exists`);
  await fs.rename(src, target);
  retargetOpenTabs(src, target);
  useBreakpoints.getState().renamePath(src, target);
    useBookmarks.getState().renamePath(src, target);
  await syncLegacyProjects(src, target);
  void historyHooks.afterMove(src, target);
  return target;
}

export async function deleteEntries(paths: string[], toTrash = true): Promise<void> {
  const fs = (await platformReady).fs;
  await historyHooks.beforeDelete(paths);
  for (const p of paths) {
    for (const m of EditorService.listOpenModels()) {
      const mp = fromFileUri(m.uri.toString());
      if (isUnder(p, mp, true)) await EditorService.closeTab(mp).catch(() => false);
    }
    await fs.remove(p, { recursive: true, toTrash });
    await syncLegacyProjects(p, null);
  }
}
