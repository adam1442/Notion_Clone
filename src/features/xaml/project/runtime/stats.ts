import { create } from 'zustand';

export interface WpfStats {
  state: 'off' | 'indexing' | 'ready' | 'paused';
  types: number;
  resources: number;
  files: number;
}

/** Tiny store shown by the status-bar widget (kept out of the lazy runtime chunk). */
export const useWpfStats = create<WpfStats>(() => ({ state: 'off', types: 0, resources: 0, files: 0 }));
