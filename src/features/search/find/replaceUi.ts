import { create } from 'zustand';

/** Lets the popup ask the Find tool window (which owns the confirmation dialog) to start a replace. */
export type ReplaceRequest = 'all' | 'file' | 'match';
export const useReplaceRequest = create<{ req: ReplaceRequest | null }>(() => ({ req: null }));
export const requestReplace = (r: ReplaceRequest): void => useReplaceRequest.setState({ req: r });
