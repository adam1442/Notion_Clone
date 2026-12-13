import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { createDefaultMeta, type DefaultNames } from '@/core/database/defaults';
import { invertChange, isEmptyChange, type Change } from '@/core/database/ops';
import { createHistory, type History } from '@/core/history/history';
import { newId } from '@/core/model/ids';
import type { DatabaseMeta } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { databaseRepo } from '@/core/repo/databaseRepo';
import { translate } from '@/i18n';
import { useSettingsStore } from './settingsStore';
import { useUiStore } from './uiStore';
import { onPagesDuplicated, trackInflight, useWorkspaceStore } from './workspaceStore';

/**
 * Database definitions (columns + views) and every database mutation.
 *
 * All edits go through `apply(databaseId, label, change)`: one place that (1) applies the change to
 * memory optimistically, (2) persists pages + meta in a single IndexedDB transaction, (3) records a
 * snapshot-based undo entry in the database's own history (scoped per database), (4) rolls back and
 * tells the user when persistence fails. Planners in core/database/ops.ts decide *what* changes.
 */
interface DatabaseState {
  metas: Record<ID, DatabaseMeta>;
  loaded: boolean;
  load: () => Promise<void>;
  /** Creates a database page (+ default Title/Tags/Date/Status schema and one "Table" view). */
  createDatabase: (parentId: ID | null) => Page;
  /** Recreates the default schema for a database page whose meta is missing (e.g. failed write). */
  ensureMeta: (pageId: ID) => void;
  apply: (databaseId: ID, label: string, change: Change) => boolean;
  undo: (databaseId: ID) => string | null;
  redo: (databaseId: ID) => string | null;
}

const histories = new Map<ID, History>();

/** One history per database; created on first use. Exposed for the UI (undo/redo availability). */
export function historyOf(databaseId: ID): History {
  let history = histories.get(databaseId);
  if (!history) {
    history = createHistory();
    histories.set(databaseId, history);
  }
  return history;
}

function defaultNames(): DefaultNames {
  const language = useSettingsStore.getState().language;
  return {
    title: translate(language, 'db.default.title'),
    tags: translate(language, 'db.default.tags'),
    date: translate(language, 'db.default.date'),
    status: translate(language, 'db.default.status'),
    notStarted: translate(language, 'db.default.notStarted'),
    inProgress: translate(language, 'db.default.inProgress'),
    done: translate(language, 'db.default.done'),
    view: translate(language, 'db.default.view'),
  };
}

export const useDatabaseStore = create<DatabaseState>()(
  immer((set, get) => {
    /** Applies a change to memory + IndexedDB with rollback; does not touch history. */
    const perform = (databaseId: ID, change: Change): void => {
      const workspace = useWorkspaceStore.getState();
      const touched = [...change.upsert.map((p) => p.id), ...change.remove];
      const beforePages = new Map<ID, Page | undefined>(
        touched.map((id) => [id, workspace.pages[id]]),
      );
      const beforeMeta = change.meta ? get().metas[change.meta.pageId] : undefined;
      const extraBefore = (change.extraMetas ?? []).map((m) => get().metas[m.pageId]);

      workspace.applyLocal(change.upsert, change.remove);
      const nextMeta = change.meta;
      if (nextMeta) {
        set((s) => {
          s.metas[nextMeta.pageId] = nextMeta;
        });
      }
      for (const extra of change.extraMetas ?? []) {
        set((s) => {
          s.metas[extra.pageId] = extra;
        });
      }
      const task = databaseRepo.commit(change).catch(() => {
        const restore: Page[] = [];
        const drop: ID[] = [];
        for (const [id, page] of beforePages) {
          if (page) restore.push(page);
          else drop.push(id);
        }
        useWorkspaceStore.getState().applyLocal(restore, drop);
        if (nextMeta && beforeMeta) {
          set((s) => {
            s.metas[nextMeta.pageId] = beforeMeta;
          });
        }
        (change.extraMetas ?? []).forEach((m, i) => {
          const before = extraBefore[i];
          set((s) => {
            if (before) s.metas[m.pageId] = before;
            else delete s.metas[m.pageId];
          });
        });
        histories.get(databaseId)?.clear(); // stored state no longer matches the recorded snapshots
        useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
      });
      trackInflight(task);
    };

    /**
     * Undo/redo replays whole-record snapshots. Fields the database layer never edits (the row's
     * body, icon, cover, favourite flag) are carried over from the *current* record, so undoing a
     * cell edit can never revert text the user typed into the row's page afterwards.
     */
    const replay = (databaseId: ID, change: Change): void => {
      const pages = useWorkspaceStore.getState().pages;
      const upsert = change.upsert.map((page) => {
        const current = pages[page.id];
        return current
          ? {
              ...page,
              content: current.content,
              icon: current.icon,
              cover: current.cover,
              isFavorite: current.isFavorite,
            }
          : page;
      });
      perform(databaseId, { ...change, upsert });
    };

    return {
      metas: {},
      loaded: false,

      load: async () => {
        if (get().loaded) return;
        try {
          const all = await databaseRepo.listAll();
          set((s) => {
            s.metas = Object.fromEntries(all.map((m) => [m.pageId, m]));
            s.loaded = true;
          });
        } catch {
          set((s) => {
            s.loaded = true;
          });
          useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
          return;
        }

        // Metas of permanently deleted database pages are dropped (the workspace store does not
        // know about this table; subscribing keeps the two stores decoupled).
        useWorkspaceStore.subscribe((state, previous) => {
          if (state.pages === previous.pages || state.status !== 'ready') return;
          const orphans = Object.keys(get().metas).filter((id) => state.pages[id] === undefined);
          if (orphans.length === 0) return;
          set((s) => {
            for (const id of orphans) delete s.metas[id];
          });
          for (const id of orphans) histories.delete(id);
          trackInflight(databaseRepo.deleteMany(orphans).catch(() => undefined));
        });

        onPagesDuplicated((idMap) => {
          const clones: DatabaseMeta[] = [];
          for (const [from, to] of idMap) {
            const meta = get().metas[from];
            if (meta) clones.push({ ...structuredClone(meta), pageId: to });
          }
          if (clones.length === 0) return;
          set((s) => {
            for (const meta of clones) s.metas[meta.pageId] = meta;
          });
          for (const meta of clones) trackInflight(databaseRepo.put(meta).catch(() => undefined));
        });
      },

      createDatabase: (parentId) => {
        const page = useWorkspaceStore.getState().createPage(parentId, { kind: 'database' });
        get().ensureMeta(page.id);
        return page;
      },

      ensureMeta: (pageId) => {
        if (get().metas[pageId]) return;
        const meta = createDefaultMeta(pageId, defaultNames(), newId);
        set((s) => {
          s.metas[pageId] = meta;
        });
        trackInflight(
          databaseRepo.put(meta).catch(() => {
            set((s) => {
              delete s.metas[pageId];
            });
            useUiStore.getState().pushToast({ key: 'toast.persistFailed', tone: 'danger' });
          }),
        );
      },

      apply: (databaseId, label, change) => {
        if (isEmptyChange(change)) return false;
        const workspace = useWorkspaceStore.getState();
        const inverse = invertChange(
          change,
          (id) => workspace.pages[id],
          (id) => get().metas[id],
        );
        perform(databaseId, change);
        historyOf(databaseId).push({
          label,
          undo: () => replay(databaseId, inverse),
          redo: () => replay(databaseId, change),
        });
        return true;
      },

      undo: (databaseId) => historyOf(databaseId).undo()?.label ?? null,
      redo: (databaseId) => historyOf(databaseId).redo()?.label ?? null,
    };
  }),
);
