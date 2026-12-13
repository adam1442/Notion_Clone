import { nanoid } from 'nanoid';
import type { ID, Page } from '../model/types';
import type { SnapshotRepo } from '../repo/snapshotRepo';
import { decodeJson, encodeJson, fnv1a } from './codec';
import { DEFAULT_POLICY, selectForDeletion, type RetentionPolicy } from './policy';
import type { SnapshotFile, SnapshotKind, SnapshotMeta, SnapshotRecord } from './types';

export interface SnapshotService {
  /**
   * Stores a version of the page. `auto` snapshots are skipped when identical to the newest one; manual
   * and restore snapshots are always stored. Retention runs after every write.
   */
  capture(
    page: Pick<Page, 'id' | 'title' | 'content'>,
    kind: SnapshotKind,
    label: string,
    now: number,
  ): Promise<SnapshotRecord | null>;
  list(pageId: ID): Promise<SnapshotMeta[]>;
  load(id: ID): Promise<{ meta: SnapshotMeta; content: unknown } | null>;
  remove(id: ID): Promise<void>;
  /** Portable (decoded) form of every snapshot, for `.daftar.json`. */
  exportAll(): Promise<SnapshotFile[]>;
  /** Re-encodes portable snapshots (import / restore from backup). */
  importAll(files: readonly SnapshotFile[]): Promise<SnapshotRecord[]>;
  /** Encodes without writing: needed when the write happens inside another repository's transaction. */
  prepare(files: readonly SnapshotFile[]): Promise<SnapshotRecord[]>;
}

/** Decodes stored records into the portable form; corrupt payloads are skipped. */
export async function recordsToFiles(records: readonly SnapshotRecord[]): Promise<SnapshotFile[]> {
  const files: SnapshotFile[] = [];
  for (const record of records) {
    try {
      const content: unknown = JSON.parse(await decodeJson(record.enc, record.data));
      files.push({
        id: record.id,
        pageId: record.pageId,
        createdAt: record.createdAt,
        kind: record.kind,
        label: record.label,
        title: record.title,
        content,
      });
    } catch {
      // A corrupt payload is skipped rather than failing the whole export/restore.
    }
  }
  return files;
}

export const toMeta = (r: SnapshotRecord): SnapshotMeta => ({
  id: r.id,
  pageId: r.pageId,
  createdAt: r.createdAt,
  kind: r.kind,
  label: r.label,
  title: r.title,
  hash: r.hash,
  size: r.size,
});

export function createSnapshotService(
  repo: SnapshotRepo,
  policy: RetentionPolicy = DEFAULT_POLICY,
): SnapshotService {
  const encode = async (
    pageId: ID,
    title: string,
    content: unknown,
    kind: SnapshotKind,
    label: string,
    createdAt: number,
    id: ID = nanoid(12),
  ): Promise<SnapshotRecord> => {
    const json = JSON.stringify(content ?? null);
    const { enc, data } = await encodeJson(json);
    return { id, pageId, createdAt, kind, label, title, enc, data, hash: fnv1a(json), size: json.length };
  };

  const api: SnapshotService = {
    capture: async (page, kind, label, now) => {
      if (page.content === null || page.content === undefined) return null;
      const record = await encode(page.id, page.title, page.content, kind, label, now);
      if (kind === 'auto') {
        const [newest] = await repo.listByPage(page.id);
        if (newest && newest.hash === record.hash) return null;
      }
      await repo.put(record);
      const all = await repo.listByPage(page.id);
      const doomed = selectForDeletion(all, now, policy);
      if (doomed.length > 0) await repo.remove(doomed);
      return record;
    },
    list: async (pageId) => (await repo.listByPage(pageId)).map(toMeta),
    load: async (id) => {
      const record = await repo.get(id);
      if (!record) return null;
      try {
        const content: unknown = JSON.parse(await decodeJson(record.enc, record.data));
        return { meta: toMeta(record), content };
      } catch {
        return null;
      }
    },
    remove: (id) => repo.remove([id]),
    exportAll: async () => recordsToFiles(await repo.all()),
    prepare: async (files) => {
      const records: SnapshotRecord[] = [];
      for (const f of files) {
        records.push(await encode(f.pageId, f.title, f.content, f.kind, f.label, f.createdAt, f.id));
      }
      return records;
    },
    importAll: async (files) => {
      const records = await api.prepare(files);
      await repo.bulkPut(records);
      return records;
    },
  };
  return api;
}
