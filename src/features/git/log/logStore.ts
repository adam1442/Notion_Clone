import { create } from 'zustand';
import { useLayout } from '@/state/layout.store';
import { relPath } from '../utils';
import { currentRoot } from '../controller';

export type LogTab = 'log' | 'console' | 'stash';

export interface LogFilter {
  rev?: string;
  all: boolean;
  author: string;
  since: string;
  until: string;
  text: string;
  /** Repo-relative path (file or folder). */
  path?: string;
  follow?: boolean;
  lines?: { path: string; start: number; end: number };
}

export const EMPTY_FILTER: LogFilter = { all: true, author: '', since: '', until: '', text: '' };

interface LogUi {
  tab: LogTab;
  filter: LogFilter;
  selected: string | null;
  /** Bumped to force a reload (after commits, fetches …). */
  reload: number;
  setTab(t: LogTab): void;
  patchFilter(p: Partial<LogFilter>): void;
  resetFilter(): void;
  select(hash: string | null): void;
  bump(): void;
}

export const useLogUi = create<LogUi>((set) => ({
  tab: 'log',
  filter: EMPTY_FILTER,
  selected: null,
  reload: 0,
  setTab: (tab) => set({ tab }),
  patchFilter: (p) => set((s) => ({ filter: { ...s.filter, ...p } })),
  resetFilter: () => set({ filter: EMPTY_FILTER }),
  select: (selected) => set({ selected }),
  bump: () => set((s) => ({ reload: s.reload + 1 })),
}));

export function showGitWindow(tab: LogTab = 'log'): void {
  useLogUi.getState().setTab(tab);
  useLayout.getState().showToolWindow('git-log');
}

/** File/folder history (`git log --follow -- path`) or selection history (`-L start,end:path`). */
export function showHistory(absPath: string, lines?: { start: number; end: number }): void {
  const root = currentRoot();
  if (!root) return;
  const rel = relPath(root, absPath);
  useLogUi.setState({
    filter: { ...EMPTY_FILTER, all: false, path: lines ? undefined : rel, follow: !lines, lines: lines ? { path: rel, ...lines } : undefined },
    selected: null,
  });
  showGitWindow('log');
}

export function showCommitInLog(hash: string): void {
  useLogUi.setState({ filter: EMPTY_FILTER, selected: hash });
  showGitWindow('log');
}
