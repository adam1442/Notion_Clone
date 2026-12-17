import { create } from 'zustand';
import { uid } from '@/core/ids';

/** One side of a diff. `workingPath` makes the side editable and backed by the live document of that file. */
export interface DiffSide {
  /** Header label, e.g. "HEAD" or "Working Tree". */
  label: string;
  text: string;
  /** Used for the language (extension) of the temporary model. */
  path: string;
  workingPath?: string;
}

export interface DiffOptions {
  title?: string;
  sideBySide?: boolean;
  ignoreWhitespace?: boolean;
}

export interface DiffRequest {
  id: string;
  left: DiffSide;
  right: DiffSide;
  opts: DiffOptions;
}

interface DiffState {
  current: DiffRequest | null;
  open(left: DiffSide, right: DiffSide, opts?: DiffOptions): void;
  close(): void;
}

/** Backing store of `EditorService.openDiff` (one overlay at a time). */
export const useDiffs = create<DiffState>((set) => ({
  current: null,
  open: (left, right, opts = {}) => set({ current: { id: uid('diff'), left, right, opts } }),
  close: () => set({ current: null }),
}));
