import type { ID } from '../model/types';

/** `auto` = idle snapshot, `manual` = "Save version" (labelled), `restore` = safety copy taken before a restore. */
export type SnapshotKind = 'auto' | 'manual' | 'restore';

/**
 * One stored page version (Dexie table `snapshots`, schema v6). `data` is the JSON of the page content,
 * gzip-compressed when the platform has CompressionStream (`enc: 'gzip'`) and plain text otherwise
 * (`enc: 'json'`). Kept in its own table so page records (and the page list) stay small.
 */
export interface SnapshotRecord {
  id: ID;
  pageId: ID;
  createdAt: number;
  kind: SnapshotKind;
  label: string;
  /** Title at capture time, so a version still reads sensibly after a rename. */
  title: string;
  enc: 'gzip' | 'json';
  data: Uint8Array | string;
  /** FNV-1a of the JSON; lets us skip identical consecutive snapshots without decoding. */
  hash: string;
  /** Uncompressed size in characters, shown in the list. */
  size: number;
}

export type SnapshotMeta = Omit<SnapshotRecord, 'data' | 'enc'>;

/** Portable form used in `.daftar.json`: decoded content, so the file stays readable and format-independent. */
export interface SnapshotFile {
  id: ID;
  pageId: ID;
  createdAt: number;
  kind: SnapshotKind;
  label: string;
  title: string;
  content: unknown;
}
