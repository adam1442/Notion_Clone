import { create } from 'zustand';

export type DebugTab = 'debugger' | 'watches' | 'console' | 'output' | 'dapLog';
interface UiState {
  tab: DebugTab;
  /** Name of a top-level variable to flash in the Variables tree ("Show in Variables tree"). */
  highlight?: string;
  evalOpen: boolean; evalText: string;
  bpOpen: boolean;
  editBpId?: string;
  attachOpen: boolean;
  setTab(tab: DebugTab): void;
  openEval(text?: string): void; closeEval(): void;
  openBreakpoints(): void; closeBreakpoints(): void;
  editBreakpoint(id?: string): void;
  openAttach(): void; closeAttach(): void;
  flash(name: string | undefined): void;
}
export const useDebugUi = create<UiState>((set) => ({
  tab: 'debugger', evalOpen: false, evalText: '', bpOpen: false, attachOpen: false,
  setTab: (tab) => set({ tab }),
  openEval: (text) => set((s) => ({ evalOpen: true, evalText: text ?? s.evalText })),
  closeEval: () => set({ evalOpen: false }),
  openBreakpoints: () => set({ bpOpen: true }),
  closeBreakpoints: () => set({ bpOpen: false }),
  editBreakpoint: (id) => set({ editBpId: id }),
  openAttach: () => set({ attachOpen: true }),
  closeAttach: () => set({ attachOpen: false }),
  flash: (name) => set({ highlight: name, ...(name ? { tab: 'debugger' as const } : {}) }),
}));
