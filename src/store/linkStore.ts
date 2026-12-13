import { create } from 'zustand';
import type { ID } from '@/core/model/types';
import { linkRepo } from '@/core/repo/linkRepo';
import { useUiStore } from './uiStore';

/**
 * In-memory mirror of the derived backlinks index. The whole edge list is small (one row per
 * mention), so it is loaded once at boot; backlinks of a page are derived from `outgoing`.
 * The persisted `links` table is rewritten per source page whenever that page's content saves.
 */
interface LinkState {
  outgoing: Record<ID, readonly ID[]>;
  load: () => Promise<void>;
  setOutgoing: (sourceId: ID, targetIds: readonly ID[]) => Promise<void>;
  removePages: (ids: readonly ID[]) => void;
}

function sameList(a: readonly ID[] | undefined, b: readonly ID[]): boolean {
  if (!a) return b.length === 0;
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export const useLinkStore = create<LinkState>()((set, get) => ({
  outgoing: {},

  load: async () => {
    const edges = await linkRepo.listAll();
    const outgoing: Record<ID, ID[]> = {};
    for (const edge of edges) (outgoing[edge.sourceId] ??= []).push(edge.targetId);
    set({ outgoing });
  },

  setOutgoing: async (sourceId, targetIds) => {
    const unique = [...new Set(targetIds)].filter((id) => id !== sourceId);
    if (sameList(get().outgoing[sourceId], unique)) return;
    set((s) => {
      const next = { ...s.outgoing };
      if (unique.length > 0) next[sourceId] = unique;
      else delete next[sourceId];
      return { outgoing: next };
    });
    try {
      await linkRepo.replaceFor(sourceId, unique);
    } catch {
      useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
    }
  },

  removePages: (ids) => {
    const gone = new Set(ids);
    set((s) => {
      const next: Record<ID, readonly ID[]> = {};
      for (const [source, targets] of Object.entries(s.outgoing)) {
        if (gone.has(source)) continue;
        const kept = targets.filter((t) => !gone.has(t));
        if (kept.length > 0) next[source] = kept;
      }
      return { outgoing: next };
    });
  },
}));

/** Ids of pages that mention `targetId`. */
export function backlinksOf(outgoing: Record<ID, readonly ID[]>, targetId: ID): ID[] {
  const sources: ID[] = [];
  for (const [source, targets] of Object.entries(outgoing)) {
    if (targets.includes(targetId)) sources.push(source);
  }
  return sources;
}
