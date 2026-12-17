import { create } from 'zustand';
import type { FileChange } from '../types';

export type GroupBy = 'directory' | 'none';

interface CommitUi {
  /** Tracked changes the user unchecked (default: checked). */
  unchecked: Set<string>;
  /** Untracked files the user checked (default: unchecked). */
  checkedU: Set<string>;
  message: string;
  amend: boolean;
  signoff: boolean;
  groupBy: GroupBy;
  preview: boolean;
  setMessage(m: string): void;
  setAmend(v: boolean): void;
  setSignoff(v: boolean): void;
  setGroupBy(g: GroupBy): void;
  setPreview(v: boolean): void;
  setChecked(files: readonly FileChange[], value: boolean): void;
  reset(): void;
}

export const useCommitUi = create<CommitUi>((set) => ({
  unchecked: new Set(),
  checkedU: new Set(),
  message: '',
  amend: false,
  signoff: false,
  groupBy: 'directory',
  preview: false,
  setMessage: (message) => set({ message }),
  setAmend: (amend) => set({ amend }),
  setSignoff: (signoff) => set({ signoff }),
  setGroupBy: (groupBy) => set({ groupBy }),
  setPreview: (preview) => set({ preview }),
  setChecked: (files, value) =>
    set((s) => {
      const unchecked = new Set(s.unchecked);
      const checkedU = new Set(s.checkedU);
      for (const f of files) {
        if (f.kind === 'untracked') {
          if (value) checkedU.add(f.path);
          else checkedU.delete(f.path);
        } else if (value) unchecked.delete(f.path);
        else unchecked.add(f.path);
      }
      return { unchecked, checkedU };
    }),
  reset: () => set({ unchecked: new Set(), checkedU: new Set(), message: '', amend: false }),
}));

export const isChecked = (c: FileChange, unchecked: ReadonlySet<string>, checkedU: ReadonlySet<string>): boolean => (c.kind === 'untracked' ? checkedU.has(c.path) : !unchecked.has(c.path));
