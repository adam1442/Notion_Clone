import type { DaftarDB } from '../db/dexie';
import { getDb } from '../db/dexie';
import type { Asset, ID } from '../model/types';

/** Image blobs live in their own table so page records (loaded wholesale at boot) stay small. */
export interface AssetRepo {
  put(asset: Asset): Promise<void>;
  get(id: ID): Promise<Asset | undefined>;
  /** Ids of assets that were uploaded on any of the given pages. */
  idsForPages(pageIds: readonly ID[]): Promise<ID[]>;
  deleteMany(ids: readonly ID[]): Promise<void>;
}

export function createAssetRepo(db: DaftarDB): AssetRepo {
  return {
    put: async (asset) => {
      await db.assets.put(asset);
    },
    get: (id) => db.assets.get(id),
    idsForPages: async (pageIds) => {
      if (pageIds.length === 0) return [];
      const keys = await db.assets
        .where('pageId')
        .anyOf([...pageIds])
        .primaryKeys();
      return keys;
    },
    deleteMany: async (ids) => {
      if (ids.length === 0) return;
      await db.assets.bulkDelete([...ids]);
    },
  };
}

export const assetRepo: AssetRepo = createAssetRepo(getDb());
