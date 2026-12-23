import { create } from 'zustand';
import type { PluginRecord } from './types';

interface PluginStoreState {
  /** Sorted by display name. Replaced (new array) on every change so selectors compare by reference. */
  plugins: readonly PluginRecord[];
  /** Bumped when only the logs changed, so views can refresh without re-rendering the list. */
  ready: boolean;
}

/** Read model for the UI. Written only by the host (`PluginHost.publish`). */
export const usePluginStore = create<PluginStoreState>(() => ({ plugins: [], ready: false }));

export const selectPlugins = (s: PluginStoreState): readonly PluginRecord[] => s.plugins;
export const selectPlugin = (id: string) => (s: PluginStoreState): PluginRecord | undefined => s.plugins.find((p) => p.id === id);
export const selectActiveCount = (s: PluginStoreState): number => s.plugins.filter((p) => p.status === 'active').length;
export const selectNeedsReload = (s: PluginStoreState): boolean => s.plugins.some((p) => p.requiresReload);
export const selectByStatus = (status: PluginRecord['status']) => (s: PluginStoreState): readonly PluginRecord[] => s.plugins.filter((p) => p.status === status);
