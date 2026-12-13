import type Dexie from 'dexie';
import type { Transaction } from 'dexie';
import type { DatabaseMeta } from '../model/database';
import type { Page } from '../model/types';
import { deriveAllEdges, type RelationEdge } from '../relations/edges';

/**
 * Versioned schema history. Rules:
 *  - Never edit a released migration; append a new version.
 *  - `stores` lists only tables whose index definition changed in that version
 *    (Dexie carries unchanged tables forward). `null` deletes a table.
 *  - Data transformations go in `upgrade`, which runs inside Dexie's upgrade transaction.
 */
export interface Migration {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    stores: {
      // NOTE: IndexedDB skips records whose index key is invalid (null). Root pages
      // (parentId = null) therefore are absent from `parentId` / `[parentId+order]`; the
      // workspace store loads all pages and builds the tree in memory, so nothing depends
      // on those indexes for root-level lookups. See docs/DATA_MODEL.md.
      pages: 'id, parentId, [parentId+order], archivedAt, updatedAt',
      settings: 'key',
    },
  },
  {
    // Phase 2: image blobs and the derived backlinks index. Both are additive; no data upgrade.
    version: 2,
    stores: {
      assets: 'id, pageId',
      links: '[sourceId+targetId], sourceId, targetId',
    },
  },
  {
    // Phase 3: column + view definitions of databases, keyed by the database page id. Rows are
    // ordinary `pages` records, so no data upgrade and no index change on `pages`.
    version: 3,
    stores: { databases: 'pageId' },
  },
  {
    // Phase 5: persisted full-text index (one record, rebuilt when its version changes) and rotating
    // daily snapshots (`id` = date or a fixed slot name). Both are derived/safety data, no upgrade.
    version: 4,
    stores: { searchIndex: 'key', backups: 'id, createdAt' },
  },
  {
    // Phase 6A: derived relation index, one record per (from row, relation property, to row).
    // Additive; the upgrade backfills it from existing pages + database metas (empty for data that
    // predates relations, but correct for any database restored from a newer backup).
    version: 5,
    stores: { relations: '[fromRowId+propId+toRowId], [fromRowId+propId], fromRowId, toRowId' },
    upgrade: async (tx) => {
      const metas = await tx.table<DatabaseMeta>('databases').toArray();
      const pages = await tx.table<Page>('pages').toArray();
      await tx.table<RelationEdge>('relations').bulkPut(deriveAllEdges(pages, metas));
    },
  },
  {
    // Phase 6B: page version history. One record per snapshot (compressed content, see core/versions).
    // Additive: no data upgrade; existing pages simply have no history until their next edit.
    version: 6,
    stores: { snapshots: 'id, pageId, [pageId+createdAt], createdAt' },
  },
];

export function applyMigrations(db: Dexie): void {
  for (const migration of MIGRATIONS) {
    const version = db.version(migration.version).stores(migration.stores);
    if (migration.upgrade) version.upgrade(migration.upgrade);
  }
}
