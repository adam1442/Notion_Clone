import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { createKeyedDebouncer } from '@/core/lib/keyedDebounce';
import {
  CycleError,
  planArchive,
  planCreate,
  planDelete,
  planDuplicateTree,
  planMove,
  planRestore,
} from '@/core/lib/pageOps';
import { buildTreeIndex } from '@/core/lib/tree';
import { collectAssetIds, extractMentionTargets, syncMentionLabels } from '@/core/editor/docQuery';
import { isDocNode } from '@/core/editor/docTypes';
import { newId } from '@/core/model/ids';
import { isPage } from '@/core/model/schema';
import type { ID, Page } from '@/core/model/types';
import { assetRepo } from '@/core/repo/assetRepo';
import { snapshotRepo } from '@/core/repo/snapshotRepo';
import { linkRepo } from '@/core/repo/linkRepo';
import { pageRepo } from '@/core/repo/pageRepo';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';
import { translate, type MessageKey, type MessageParams } from '@/i18n';
import { buildWelcomePages } from './seed';
import { useLinkStore } from './linkStore';
import { useSettingsStore } from './settingsStore';
import { flushUi, useUiStore, type ToastTone } from './uiStore';

/** `safe`: the database opened but holds records that are not valid pages (offered: export raw, continue). */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'safe';
/** State of the debounced body write: drives the subtle "Saved" indicator. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface CreateInit {
  title?: string;
  icon?: string | null;
  kind?: Page['kind'];
}

interface WorkspaceState {
  pages: Record<ID, Page>;
  status: LoadStatus;
  /** Set once after the first-run seed so the router can open the Welcome page. */
  firstRunPageId: ID | null;
  saveState: SaveState;
  /** Number of stored page records that failed validation at load. */
  invalidCount: number;
  load: () => Promise<void>;
  /** Re-runs `load` from scratch (safe-mode "try again"). */
  retryLoad: () => Promise<void>;
  /** Accepts the valid records and opens the app; damaged ones stay untouched in the database. */
  continueInSafeMode: () => void;
  createPage: (parentId: ID | null, init?: CreateInit) => Page;
  /**
   * Memory-only write used by the database store, which persists pages and its own meta in a
   * single IndexedDB transaction (and owns rollback). Not for general use.
   */
  applyLocal: (upsert: readonly Page[], remove: readonly ID[]) => void;
  renamePage: (id: ID, title: string) => void;
  setIcon: (id: ID, icon: string | null) => void;
  /**
   * Schedules a debounced write of the editor document (TipTap JSON). `read` is called only when
   * the write actually happens, so keystrokes never serialise the document.
   */
  setContent: (id: ID, read: () => unknown) => void;
  /** Writes any pending body edit now (blur, unmount, pagehide). */
  flushContent: () => Promise<void>;
  /** `position` counts the new parent's live children *excluding* the moving page. */
  movePage: (id: ID, parentId: ID | null, position: number) => boolean;
  duplicatePage: (id: ID) => ID | null;
  archivePage: (id: ID) => void;
  restorePage: (id: ID) => void;
  deletePermanently: (id: ID) => void;
  toggleFavorite: (id: ID) => void;
  /** Resolves once the debounced title writes and all in-flight persistence have finished. */
  settled: () => Promise<void>;
}

const TITLE_DEBOUNCE_MS = 300;
/** Body autosave delay (phase 2 spec: 400 ms). */
const CONTENT_DEBOUNCE_MS = 400;
const inflight = new Set<Promise<void>>();
const duplicateListeners = new Set<(idMap: ReadonlyMap<ID, ID>) => void>();

/** Registers a persistence task so `settled()` (and tests) can await it. */
export function trackInflight(task: Promise<void>): void {
  inflight.add(task);
  void task.finally(() => inflight.delete(task));
}

/** Lets the database store clone a database's meta when its page is duplicated (no import cycle). */
export function onPagesDuplicated(listener: (idMap: ReadonlyMap<ID, ID>) => void): () => void {
  duplicateListeners.add(listener);
  return () => duplicateListeners.delete(listener);
}

/** Handle to the title debouncer so the unload hook can flush it (declared before the store). */
const writers: {
  title: { flush: () => Promise<void> } | null;
  content: { flush: () => Promise<void> } | null;
} = { title: null, content: null };

function toast(key: MessageKey, params?: MessageParams, tone: ToastTone = 'info'): void {
  useUiStore.getState().pushToast({ key, params, tone });
}

function displayTitle(page: Page | undefined): string {
  const language = useSettingsStore.getState().language;
  return page?.title.trim() ? page.title : translate(language, 'page.untitled');
}

export const useWorkspaceStore = create<WorkspaceState>()(
  immer((set, get) => {
    const index = () => buildTreeIndex(Object.values(get().pages));

    /**
     * Optimistic mutation: apply to memory first (instant UI), then persist; if persistence
     * rejects, restore the exact previous records and tell the user (engineering rule 4/§4).
     */
    const commit = (
      upsert: readonly Page[],
      remove: readonly ID[],
      save: () => Promise<void>,
    ): void => {
      const touched = [...upsert.map((p) => p.id), ...remove];
      const before = new Map<ID, Page | undefined>(touched.map((id) => [id, get().pages[id]]));
      set((s) => {
        for (const page of upsert) s.pages[page.id] = page;
        for (const id of remove) delete s.pages[id];
      });
      const task = save()
        .catch(() => {
          set((s) => {
            for (const [id, previous] of before) {
              if (previous) s.pages[id] = previous;
              else delete s.pages[id];
            }
          });
          toast('toast.persistFailed', undefined, 'danger');
        })
        .finally(() => inflight.delete(task));
      inflight.add(task);
    };

    const titleWriter = createKeyedDebouncer<{ title: string; updatedAt: number }>(
      TITLE_DEBOUNCE_MS,
      (id, value) => pageRepo.patch(id, value),
      (id) => {
        // Roll back to whatever is actually stored.
        void pageRepo
          .get(id)
          .then((stored) =>
            set((s) => {
              if (stored) s.pages[id] = stored;
              else delete s.pages[id];
            }),
          )
          .catch(() => undefined);
        toast('toast.persistFailed', undefined, 'danger');
      },
    );
    writers.title = titleWriter;

    /**
     * Body writes. The editor owns the live document (a keystroke must never touch Zustand/immer:
     * deep-freezing a 5,000-block doc per key would blow the frame budget), so the store copy is
     * updated only when the debounce fires, synchronously at the start of the write so that a
     * flush-on-unmount is already visible to the next mount of the same page.
     */
    const contentWriter = createKeyedDebouncer<{ read: () => unknown; updatedAt: number }>(
      CONTENT_DEBOUNCE_MS,
      async (id, value) => {
        const known = get().pages[id];
        if (!known) return;
        const content = value.read();
        const synced = isDocNode(content)
          ? syncMentionLabels(content, (target) => get().pages[target]?.title ?? null).doc
          : content;
        set((s) => {
          const target = s.pages[id];
          if (target) {
            target.content = synced;
            target.updatedAt = value.updatedAt;
          }
          s.saveState = 'saving';
        });
        await pageRepo.patch(id, { content: synced, updatedAt: value.updatedAt });
        await useLinkStore.getState().setOutgoing(id, extractMentionTargets(synced));
        set((s) => {
          if (inflightContent() === 0) s.saveState = 'saved';
        });
      },
      () => {
        set((s) => {
          s.saveState = 'error';
        });
        toast('toast.persistFailed', undefined, 'danger');
      },
    );
    writers.content = contentWriter;
    const inflightContent = (): number => contentWriter.pendingCount();

    return {
      pages: {},
      status: 'idle',
      firstRunPageId: null,
      saveState: 'idle',
      invalidCount: 0,

      retryLoad: async () => {
        set((s) => {
          s.status = 'idle';
        });
        await get().load();
      },

      continueInSafeMode: () =>
        set((s) => {
          if (s.status === 'safe') s.status = 'ready';
        }),

      load: async () => {
        if (get().status === 'loading' || get().status === 'ready') return;
        set((s) => {
          s.status = 'loading';
        });
        try {
          const stored = await pageRepo.listAll();
          let pages = stored.filter(isPage);
          const invalidCount = stored.length - pages.length;
          let firstRunPageId: ID | null = null;
          const seeded = await settingsRepo.get(SETTING_KEYS.seeded);
          if (!seeded && pages.length === 0) {
            const seed = buildWelcomePages(useSettingsStore.getState().language, Date.now());
            await pageRepo.putMany(seed.pages);
            await settingsRepo.set(SETTING_KEYS.seeded, true);
            useUiStore.getState().expandMany([seed.welcomeId]);
            pages = seed.pages;
            firstRunPageId = seed.welcomeId;
          } else if (!seeded) {
            await settingsRepo.set(SETTING_KEYS.seeded, true);
          }
          await useLinkStore
            .getState()
            .load()
            .catch(() => undefined);
          set((s) => {
            s.pages = Object.fromEntries(pages.map((p) => [p.id, p]));
            s.firstRunPageId = firstRunPageId;
            s.invalidCount = invalidCount;
            s.status = invalidCount > 0 ? 'safe' : 'ready';
          });
        } catch {
          set((s) => {
            s.status = 'error';
          });
        }
      },

      createPage: (parentId, init) => {
        const page = planCreate(index(), {
          id: newId(),
          parentId,
          now: Date.now(),
          title: init?.title,
          icon: init?.icon,
          kind: init?.kind,
        });
        commit([page], [], () => pageRepo.putMany([page]));
        if (parentId !== null) useUiStore.getState().setExpanded(parentId, true);
        return page;
      },

      applyLocal: (upsert, remove) =>
        set((s) => {
          for (const page of upsert) s.pages[page.id] = page;
          for (const id of remove) delete s.pages[id];
        }),

      renamePage: (id, title) => {
        const page = get().pages[id];
        if (!page || page.title === title) return;
        const updatedAt = Date.now();
        set((s) => {
          const target = s.pages[id];
          if (target) {
            target.title = title;
            target.updatedAt = updatedAt;
          }
        });
        titleWriter.schedule(id, { title, updatedAt });
      },

      setIcon: (id, icon) => {
        const page = get().pages[id];
        if (!page || page.icon === icon) return;
        const next = { ...page, icon, updatedAt: Date.now() };
        commit([next], [], () => pageRepo.putMany([next]));
      },

      setContent: (id, read) => {
        if (!get().pages[id]) return;
        contentWriter.schedule(id, { read, updatedAt: Date.now() });
        set((s) => {
          s.saveState = 'saving';
        });
      },

      flushContent: () => contentWriter.flush(),

      movePage: (id, parentId, position) => {
        if (!get().pages[id]) return false;
        try {
          const moved = planMove(index(), id, parentId, position, Date.now());
          commit([moved], [], () => pageRepo.putMany([moved]));
          if (parentId !== null) useUiStore.getState().setExpanded(parentId, true);
          return true;
        } catch (error) {
          if (error instanceof CycleError) {
            toast('toast.moveInvalid', undefined, 'danger');
            return false;
          }
          throw error;
        }
      },

      duplicatePage: (id) => {
        if (!get().pages[id]) return null;
        const suffix = translate(useSettingsStore.getState().language, 'page.copySuffix');
        const { copies, idMap } = planDuplicateTree(index(), id, Date.now(), newId, suffix);
        const root = copies[0];
        if (!root) return null;
        commit(copies, [], () => pageRepo.putMany(copies));
        for (const listener of duplicateListeners) listener(idMap);
        toast('toast.duplicated', { title: displayTitle(root) }, 'success');
        return root.id;
      },

      archivePage: (id) => {
        if (!get().pages[id]) return;
        const title = displayTitle(get().pages[id]);
        const changed = planArchive(index(), id, Date.now());
        if (changed.length === 0) return;
        commit(changed, [], () => pageRepo.putMany(changed));
        toast('toast.trashed', { title }, 'info');
      },

      restorePage: (id) => {
        if (!get().pages[id]) return;
        const changed = planRestore(index(), id, Date.now());
        if (changed.length === 0) return;
        commit(changed, [], () => pageRepo.putMany(changed));
        toast('toast.restored', { title: displayTitle(get().pages[id]) }, 'success');
      },

      deletePermanently: (id) => {
        if (!get().pages[id]) return;
        const title = displayTitle(get().pages[id]);
        const ids = planDelete(index(), id);
        for (const removed of ids) {
          titleWriter.cancel(removed);
          contentWriter.cancel(removed);
        }
        // Images are shared by duplicated pages, so an asset is only dropped when no surviving
        // page still references it.
        const gone = new Set(ids);
        const stillUsed = new Set<ID>();
        for (const page of Object.values(get().pages)) {
          if (!gone.has(page.id))
            for (const asset of collectAssetIds(page.content)) stillUsed.add(asset);
        }
        useLinkStore.getState().removePages(ids);
        commit([], ids, async () => {
          await pageRepo.deleteMany(ids);
          const owned = await assetRepo.idsForPages(ids);
          await assetRepo.deleteMany(owned.filter((asset) => !stillUsed.has(asset)));
          await linkRepo.removeForPages(ids);
          // Version history is garbage-collected with the page (phase 6B).
          await snapshotRepo.removeForPages(ids);
        });
        toast('toast.deleted', { title }, 'info');
      },

      toggleFavorite: (id) => {
        const page = get().pages[id];
        if (!page) return;
        const next = { ...page, isFavorite: !page.isFavorite, updatedAt: Date.now() };
        commit([next], [], () => pageRepo.putMany([next]));
      },

      settled: async () => {
        await titleWriter.flush();
        await contentWriter.flush();
        await Promise.all([...inflight]);
      },
    };
  }),
);

/** Flush pending debounced writes when the page is hidden or closed (rule: no lost edits). */
export function installUnloadFlush(): () => void {
  const flush = (): void => {
    void writers.title?.flush();
    void writers.content?.flush();
    void flushUi();
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') flush();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flush);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', flush);
  };
}
