import { create } from 'zustand';

/** `ready` flips once persisted state is loaded and the last workspace (if any) was restored; gates the Welcome screen. */
export const useBoot = create<{ ready: boolean }>(() => ({ ready: false }));
