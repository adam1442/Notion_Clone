import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { DatabaseMeta } from '../model/database';
import type { RelationEdge } from '../relations/edges';
import type { Asset, BackupRecord, ID, Page, PageLink, SearchIndexRecord, SettingRecord } from '../model/types';
import type { SnapshotRecord } from '../versions/types';
import { applyMigrations } from './migrations';

export const DB_NAME = 'daftar';

export class DaftarDB extends Dexie {
  pages!: Table<Page, ID>;
  settings!: Table<SettingRecord, string>;
  assets!: Table<Asset, ID>;
  links!: Table<PageLink, [ID, ID]>;
  databases!: Table<DatabaseMeta, ID>;
  searchIndex!: Table<SearchIndexRecord, string>;
  backups!: Table<BackupRecord, string>;
  relations!: Table<RelationEdge, [ID, string, ID]>;
  snapshots!: Table<SnapshotRecord, ID>;

  constructor(name: string = DB_NAME) {
    super(name);
    applyMigrations(this);
  }
}

let instance: DaftarDB | null = null;

/** Lazy singleton: constructing Dexie is cheap, but nothing opens until first use. */
export function getDb(): DaftarDB {
  instance ??= new DaftarDB();
  return instance;
}
