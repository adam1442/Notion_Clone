import type { ID, Page } from '@/core/model/types';
import { pageRepo } from '@/core/repo/pageRepo';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

export type PageOption = 'fullWidth' | 'smallText' | 'locked';

/** Optimistic toggle of a boolean page option (memory first, then one record write; rolled back on failure). */
export function togglePageOption(id: ID, option: PageOption): void {
  const page = useWorkspaceStore.getState().pages[id];
  if (!page) return;
  const next = page[option] !== true;
  const updatedAt = Date.now();
  const apply = (value: Partial<Page>): void => useWorkspaceStore.getState().applyLocal([{ ...page, ...value }], []);
  apply({ [option]: next, updatedAt });
  void pageRepo.patch(id, { [option]: next, updatedAt }).catch(() => {
    apply(page);
    useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
  });
}

export function setPageCover(id: ID, cover: string | null): void {
  const page = useWorkspaceStore.getState().pages[id];
  if (!page || page.cover === cover) return;
  const updatedAt = Date.now();
  useWorkspaceStore.getState().applyLocal([{ ...page, cover, updatedAt }], []);
  void pageRepo.patch(id, { cover, updatedAt }).catch(() => {
    useWorkspaceStore.getState().applyLocal([page], []);
    useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
  });
}

/** Link that opens the page from any static host (HashRouter): current URL without hash + `#/p/<id>`. */
export function pageLink(id: ID): string {
  const { origin, pathname, search } = window.location;
  return `${origin}${pathname}${search}#/p/${id}`;
}

export async function copyPageLink(id: ID): Promise<void> {
  try {
    await navigator.clipboard.writeText(pageLink(id));
    useUiStore.getState().pushToast({ key: 'opt.linkCopied', tone: 'success' });
  } catch {
    useUiStore.getState().pushToast({ key: 'opt.linkFailed', tone: 'danger' });
  }
}
