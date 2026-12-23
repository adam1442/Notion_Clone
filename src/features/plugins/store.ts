import { create } from 'zustand';
import type { UpdateInfo } from './catalog';

export type PageTab = 'installed' | 'marketplace' | 'updates' | 'settings';
export type DetailTab = 'details' | 'features' | 'changelog' | 'runtime' | 'dependencies';

interface PluginUiState {
  tab: PageTab;
  detailTab: DetailTab;
  selectedId: string | null;
  query: string;
  showBuiltin: boolean;
  /** Optimistic enable state while a toggle is in flight: id → the state the user asked for. */
  pending: Readonly<Record<string, boolean>>;
  /** Plugin ids that are being installed/uninstalled/restarted right now (rows show a spinner). */
  working: ReadonlySet<string>;
  updates: readonly UpdateInfo[];
  /** Publishers the registry vouches for (✓ badge). Empty until the marketplace client reports some. */
  verifiedPublishers: ReadonlySet<string>;
  /** Id of a plugin whose row was asked to be revealed (deep link), consumed by the list. */
  revealRequest: number;
}

export const usePluginUi = create<PluginUiState>(() => ({
  tab: 'installed',
  detailTab: 'details',
  selectedId: null,
  query: '',
  showBuiltin: true,
  pending: {},
  working: new Set<string>(),
  updates: [],
  verifiedPublishers: new Set<string>(),
  revealRequest: 0,
}));

export const setUi = (patch: Partial<PluginUiState>): void => usePluginUi.setState(patch);

export function setPending(id: string, enabled: boolean | null): void {
  usePluginUi.setState((s) => {
    const next = { ...s.pending };
    if (enabled === null) delete next[id];
    else next[id] = enabled;
    return { pending: next };
  });
}

export function setWorking(id: string, on: boolean): void {
  usePluginUi.setState((s) => {
    const next = new Set(s.working);
    if (on) next.add(id);
    else next.delete(id);
    return { working: next };
  });
}

/** The marketplace client (Agent 05) feeds this after it has checked for updates. */
export const setPluginUpdates = (updates: readonly UpdateInfo[]): void => usePluginUi.setState({ updates });

const EMPTY_SET: ReadonlySet<string> = new Set<string>();
let cachedFor: readonly UpdateInfo[] | null = null;
let cachedSet: ReadonlySet<string> = EMPTY_SET;
/** Stable Set for selectors (re-created only when the update list changes). */
export function updateIdSet(updates: readonly UpdateInfo[]): ReadonlySet<string> {
  if (updates.length === 0) return EMPTY_SET;
  if (cachedFor !== updates) {
    cachedFor = updates;
    cachedSet = new Set(updates.map((u) => u.id));
  }
  return cachedSet;
}

export const setVerifiedPublishers = (publishers: Iterable<string>): void => usePluginUi.setState({ verifiedPublishers: new Set(Array.from(publishers, (p) => p.toLowerCase())) });
