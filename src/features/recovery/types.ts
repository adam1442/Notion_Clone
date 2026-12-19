/** `<appData>/recovery/<workspaceHash>/<pathHash>.json` — one per dirty buffer. */
export interface JournalEntry {
  v: 1;
  path: string;
  text: string;
  encoding: string;
  bom: boolean;
  eol: 'LF' | 'CRLF';
  savedAt: number;
  /** mtime / size of the file on disk when the journal was written (disk-change detection; no content hash is computed). */
  diskMtime: number;
  diskSize: number;
}

export interface RecoveryItem {
  id: string;
  /** Journal file name (for deletion). */
  fileName: string;
  dir: string;
  entry: JournalEntry;
  exists: boolean;
  diskText: string | null;
  diskChanged: boolean;
}
