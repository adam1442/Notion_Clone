export type HistoryEvent = 'save' | 'external' | 'before' | 'label' | 'delete' | 'auto' | 'initial';

/** One stored version of a file. `file` names the blob inside the file's history folder ('' for deletion markers). */
export interface Revision {
  id: string;
  ts: number;
  event: HistoryEvent;
  label?: string;
  /** Uncompressed size in bytes. */
  size: number;
  /** Bytes actually stored (gzip) for the blob. */
  stored: number;
  /** sha-256 hex of the raw bytes ('' for deletion markers). */
  hash: string;
  encoding: string;
  bom: boolean;
  eol: 'LF' | 'CRLF' | 'mixed' | 'none';
  gz: boolean;
  file: string;
  deleted?: boolean;
}

/** `<data>/history/<workspaceHash>/<pathHash>/manifest.json` (revisions oldest → newest). */
export interface FileManifest {
  v: 1;
  path: string;
  revs: Revision[];
}

/** Summary row of one file in the workspace index (so Recent Changes does not open thousands of manifests). */
export interface IndexEntry {
  path: string;
  ts: number;
  event: HistoryEvent;
  label?: string;
  deleted?: boolean;
  n: number;
  bytes: number;
  oldest: number;
}

export interface WorkspaceIndex {
  v: 1;
  files: Record<string, IndexEntry>;
}

export interface SnapshotMeta {
  event: HistoryEvent;
  label?: string;
  urgent?: boolean;
  /** Keep a labelled revision even if the content equals the latest one (the label is attached to it). */
  force?: boolean;
}
