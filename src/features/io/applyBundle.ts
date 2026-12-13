import { getChildren, buildTreeIndex } from '@/core/lib/tree';
import type { Bundle } from '@/core/io/bundle';
import type { ID } from '@/core/model/types';
import { bundleRepo } from '@/core/repo/bundleRepo';
import { useDatabaseStore } from '@/store/databaseStore';
import { useLinkStore } from '@/store/linkStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

/** Order key of the last live root page, so new root pages land at the end of the tree. */
export function lastRootOrder(): string | null {
  const index = buildTreeIndex(Object.values(useWorkspaceStore.getState().pages), 'live');
  const roots = getChildren(index, null);
  return roots[roots.length - 1]?.order ?? null;
}

/**
 * Persists a bundle in ONE transaction, then mirrors it into the stores. Pending debounced edits are
 * flushed first so they cannot overwrite (or be lost under) what was just written. With `replace` the
 * previous workspace is removed (restore from backup).
 */
export async function persistBundle(bundle: Bundle, replace = false): Promise<void> {
  const workspace = useWorkspaceStore.getState();
  await workspace.flushContent();
  await workspace.settled();
  if (replace) await bundleRepo.replaceAll(bundle);
  else await bundleRepo.commit(bundle);

  const keep = new Set<ID>(bundle.pages.map((p) => p.id));
  const stale = replace ? Object.keys(useWorkspaceStore.getState().pages).filter((id) => !keep.has(id)) : [];
  useWorkspaceStore.getState().applyLocal(bundle.pages, stale);
  useDatabaseStore.setState((state) => ({
    metas: {
      ...(replace ? {} : state.metas),
      ...Object.fromEntries(bundle.databases.map((meta) => [meta.pageId, meta])),
    },
  }));
  await useLinkStore.getState().load();
}
