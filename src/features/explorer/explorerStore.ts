import { create } from 'zustand';
import type { ExplorerViewId } from '../project/session';

export interface ExplorerOptions {
  alwaysSelectOpened: boolean;
  showHidden: boolean;
  showBinObj: boolean;
  nesting: boolean;
  sort: 'name' | 'type';
  compact: boolean;
  showMembers: boolean;
}

export const DEFAULT_OPTIONS: ExplorerOptions = { alwaysSelectOpened: false, showHidden: false, showBinObj: false, nesting: true, sort: 'name', compact: false, showMembers: false };
export const DEFAULT_HIDDEN_NAMES = ['bin', 'obj', '.vs', '.idea', 'node_modules', '.git'];

export interface ClipboardState { mode: 'copy' | 'cut'; paths: string[] }

interface ExplorerState {
  view: ExplorerViewId;
  options: ExplorerOptions;
  selected: string[];
  expanded: string[];
  /** Bumped when `expanded` was changed programmatically and the tree must adopt it. */
  expandedNonce: number;
  editingId: string | null;
  clipboard: ClipboardState | null;
  reveal: { id: string; nonce: number } | null;
  setView(v: ExplorerViewId): void;
  setOption<K extends keyof ExplorerOptions>(k: K, v: ExplorerOptions[K]): void;
  setSelected(ids: string[]): void;
  setExpandedFromTree(ids: string[]): void;
  setExpandedProgrammatic(ids: string[]): void;
  setEditing(id: string | null): void;
  setClipboard(c: ClipboardState | null): void;
  requestReveal(id: string): void;
  hydrate(p: { view: ExplorerViewId; expanded: string[]; selected: string[] }): void;
}

export const useExplorer = create<ExplorerState>((set) => ({
  view: 'solution',
  options: DEFAULT_OPTIONS,
  selected: [],
  expanded: [],
  expandedNonce: 0,
  editingId: null,
  clipboard: null,
  reveal: null,
  setView: (view) => set({ view }),
  setOption: (k, v) => set((s) => ({ options: { ...s.options, [k]: v } })),
  setSelected: (selected) => set({ selected }),
  setExpandedFromTree: (expanded) => set({ expanded }),
  setExpandedProgrammatic: (expanded) => set((s) => ({ expanded, expandedNonce: s.expandedNonce + 1 })),
  setEditing: (editingId) => set({ editingId }),
  setClipboard: (clipboard) => set({ clipboard }),
  requestReveal: (id) => set((s) => ({ reveal: { id, nonce: (s.reveal?.nonce ?? 0) + 1 } })),
  hydrate: (p) => set((s) => ({ ...p, expandedNonce: s.expandedNonce + 1, editingId: null })),
}));
