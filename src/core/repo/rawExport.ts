import { bytesToBase64 } from '../io/base64';
import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';

/**
 * Last-resort data access for "safe mode". It reads every table independently, so one damaged table
 * cannot hide the others, and it validates nothing: the point is to give the user their bytes back.
 */
export interface RawDump {
  format: 'daftar-raw';
  exportedAt: number;
  tables: Record<string, unknown[]>;
  /** Tables (or records) that could not be read, with the reason. */
  errors: string[];
}

export async function readRaw(db: DaftarDB = getDb(), now = Date.now()): Promise<RawDump> {
  const dump: RawDump = { format: 'daftar-raw', exportedAt: now, tables: {}, errors: [] };
  try {
    await db.open();
  } catch (error) {
    dump.errors.push(`open: ${error instanceof Error ? error.message : String(error)}`);
    return dump;
  }
  for (const table of db.tables) {
    try {
      const rows = await table.toArray();
      dump.tables[table.name] =
        table.name === 'assets'
          ? await Promise.all(
              rows.map(async (row: { blob?: Blob }) => {
                const { blob, ...rest } = row;
                try {
                  return { ...rest, data: blob ? bytesToBase64(new Uint8Array(await blob.arrayBuffer())) : null };
                } catch {
                  return { ...rest, data: null };
                }
              }),
            )
          : rows;
    } catch (error) {
      dump.errors.push(`${table.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return dump;
}

/** Deletes the whole IndexedDB database (explicitly confirmed by the user). */
export async function eraseAllLocalData(db: DaftarDB = getDb()): Promise<void> {
  db.close();
  await db.delete();
  localStorage.removeItem('daftar.boot');
}
