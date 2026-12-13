import { create } from 'zustand';

/** Open/closed state of the phase-6B overlays that are not owned by a component (quick capture, recent-pages switcher). */
interface WorkflowState {
  captureOpen: boolean;
  setCaptureOpen: (open: boolean) => void;
  switcherOpen: boolean;
  /** True when opened by the keyboard chord, so releasing the modifier key commits the choice. */
  switcherChord: boolean;
  openSwitcher: (chord: boolean) => void;
  closeSwitcher: () => void;
}

export const useWorkflowStore = create<WorkflowState>()((set) => ({
  captureOpen: false,
  setCaptureOpen: (captureOpen) => set({ captureOpen }),
  switcherOpen: false,
  switcherChord: false,
  openSwitcher: (switcherChord) => set({ switcherOpen: true, switcherChord }),
  closeSwitcher: () => set({ switcherOpen: false, switcherChord: false }),
}));
