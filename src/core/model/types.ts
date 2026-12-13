/**
 * Domain types. This file is the single source of truth for the persisted shapes;
 * see docs/DATA_MODEL.md for the reasoning behind each decision.
 */

import type { SnapshotRecord } from '../versions/types';
import type { DatabaseMeta } from './database';

export type ID = string; // nanoid(12)

export interface Page {
  id: ID;
  parentId: ID | null; // null = root level
  kind: 'page' | 'database'; // database pages are containers of row-pages
  title: string;
  icon: string | null; // emoji or lucide icon name
  cover: string | null; // `gradient:<name>` token or `asset:<id>` of an uploaded image (phase 5)
  order: string; // fractional index string, sorted within siblings
  content: unknown | null; // TipTap JSON doc (phase 2)
  props: Record<ID, PropValue>; // only meaningful when parent is a database (phase 3)
  /**
   * Per-view manual order of a database row (phase 4): view id -> fractional index. Absent = fall back to
   * `order`. Lives on the row so one move writes exactly one record (see docs/DATA_MODEL.md, "Board").
   */
  viewOrder?: Record<ID, string>;
  /** Page options (phase 5). All optional so earlier data stays valid. */
  fullWidth?: boolean;
  smallText?: boolean;
  /** Read-only: the editor and the title cannot be changed until unlocked. */
  locked?: boolean;
  isFavorite: boolean;
  archivedAt: number | null; // soft delete (trash)
  createdAt: number;
  updatedAt: number;
}

export type PropValue =
  string | number | boolean | string[] | { start: string; end?: string } | null;

// Database vocabulary (Property, View, DatabaseMeta, ...) lives in ./database.ts (phase 3).

// ---- Preferences (stored in the `settings` table) ----

export type Language = 'fa' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type CalendarKind = 'jalali' | 'gregorian';
export type DigitsKind = 'fa' | 'latin';
export type AccentName = 'indigo' | 'blue' | 'teal' | 'green' | 'rose' | 'amber';
export type Density = 'comfortable' | 'compact';
/** How a database row opens: side-peek panel or as a full page (phase 3). */
export type RowOpenMode = 'peek' | 'page';

export interface Prefs {
  language: Language;
  theme: ThemeMode;
  calendar: CalendarKind;
  digits: DigitsKind;
  accent: AccentName;
  density: Density;
  rowOpen: RowOpenMode;
}

/** Interface state that should survive a reload. */
export interface UiPersisted {
  sidebarOpen: boolean;
  sidebarWidth: number;
  expandedIds: ID[];
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

/** Binary payload of an image, stored outside the page so page JSON stays small (schema v2). */
export interface Asset {
  id: ID;
  pageId: ID;
  name: string;
  type: string; // MIME type
  size: number;
  blob: Blob;
  createdAt: number;
}

/** One edge of the derived backlinks index (schema v2): `sourceId` mentions `targetId`. */
export interface PageLink {
  sourceId: ID;
  targetId: ID;
}

/** The persisted full-text index (schema v4). `snapshot.index` is MiniSearch JSON; see core/search. */
export interface SearchIndexRecord {
  key: string;
  version: number;
  stamps: Record<string, string>;
  index: string;
  savedAt: number;
}

/**
 * One safety snapshot of the whole workspace (schema v4). `id` is `YYYY-MM-DD` for the rotating daily
 * ones, or a fixed slot (`manual`, `pre-restore`). Data is the same shape as the `.daftar.json` export
 * minus base64: assets keep their Blob, which IndexedDB stores natively.
 */
export interface BackupRecord {
  id: string;
  createdAt: number;
  pageCount: number;
  assetsIncluded: boolean;
  pages: Page[];
  databases: DatabaseMeta[];
  assets: Asset[];
  /** Raw (already compressed) page history, phase 6B. Absent in backups made before it. */
  snapshots?: SnapshotRecord[];
}
