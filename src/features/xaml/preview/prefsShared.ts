import { platform } from '@/app/services';
import { registerFlush } from '@/state/persist';
import { useWorkspace } from '@/state/workspace.store';
import { ViewPrefs } from './viewPrefs';

/** The one persistence instance of the preview (light module: the eager layout store and the lazy session manager share it). */
export const sharedPrefs = new ViewPrefs({
  get: async <T,>(k: string) => platform().store.get<T>(k),
  set: async (k, v) => void (await platform().store.set(k, v)),
});

registerFlush(() => sharedPrefs.flush());

export const loadSharedPrefs = (): Promise<void> => sharedPrefs.load(useWorkspace.getState().root);
