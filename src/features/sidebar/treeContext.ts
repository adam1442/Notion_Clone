import { createContext, useContext } from 'react';
import type { ID, Page } from '@/core/model/types';

export type DropPosition = 'before' | 'after' | 'inside';

export interface DropTarget {
  id: ID;
  position: DropPosition;
  valid: boolean;
}

export interface TreeContextValue {
  /** Page currently open in the main area. */
  activeId: ID | null;
  /** The single item with tabindex=0 (roving tabindex). */
  tabStopId: ID | null;
  renamingId: ID | null;
  drop: DropTarget | null;
  dragId: ID | null;
  isExpanded: (id: ID) => boolean;
  childrenOf: (id: ID) => readonly Page[];
  toggle: (id: ID) => void;
  setTabStop: (id: ID) => void;
  /** `title === null` cancels. `refocus` is true for keyboard commits (Enter/Escape). */
  commitRename: (id: ID, title: string | null, refocus: boolean) => void;
}

export const TreeContext = createContext<TreeContextValue | null>(null);

export function useTreeContext(): TreeContextValue {
  const value = useContext(TreeContext);
  if (!value) throw new Error('useTreeContext must be used inside <PageTree>');
  return value;
}
