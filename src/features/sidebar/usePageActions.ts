import { useMemo } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { buildTreeIndex, getAncestors } from '@/core/lib/tree';
import type { ID } from '@/core/model/types';
import { useDatabaseStore } from '@/store/databaseStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

export interface PageActions {
  open: (id: ID) => void;
  create: (parentId: ID | null) => void;
  createDatabase: (parentId: ID | null) => void;
  rename: (id: ID) => void;
  duplicate: (id: ID) => void;
  toggleFavorite: (id: ID) => void;
  trash: (id: ID) => void;
  restore: (id: ID) => void;
  deleteForever: (id: ID) => void;
}

/**
 * Single place where UI intents become store operations + navigation, so the tree, the
 * favorites list, the trash and keyboard shortcuts all behave identically.
 */
export function usePageActions(): PageActions {
  const navigate = useNavigate();
  const currentId = useMatch('/p/:id')?.params['id'] ?? null;

  return useMemo<PageActions>(() => {
    const store = useWorkspaceStore.getState;

    /** True when `id` is the open page or one of its ancestors (so it is about to vanish). */
    const affectsCurrent = (id: ID): boolean => {
      if (currentId === null) return false;
      if (currentId === id) return true;
      const index = buildTreeIndex(Object.values(store().pages));
      return getAncestors(index, currentId).some((page) => page.id === id);
    };

    return {
      open: (id) => navigate(`/p/${id}`),
      create: (parentId) => {
        const page = store().createPage(parentId);
        navigate(`/p/${page.id}`, { state: { focusTitle: true } });
      },
      createDatabase: (parentId) => {
        const page = useDatabaseStore.getState().createDatabase(parentId);
        navigate(`/p/${page.id}`, { state: { focusTitle: true } });
      },
      rename: (id) => useUiStore.getState().setRenaming(id),
      duplicate: (id) => {
        const copyId = store().duplicatePage(id);
        if (copyId) navigate(`/p/${copyId}`);
      },
      toggleFavorite: (id) => store().toggleFavorite(id),
      trash: (id) => {
        const leaving = affectsCurrent(id);
        store().archivePage(id);
        if (leaving) navigate('/');
      },
      restore: (id) => store().restorePage(id),
      deleteForever: (id) => {
        const leaving = affectsCurrent(id);
        store().deletePermanently(id);
        if (leaving) navigate('/');
      },
    };
  }, [navigate, currentId]);
}
