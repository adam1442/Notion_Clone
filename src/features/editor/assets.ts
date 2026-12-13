import { newId } from '@/core/model/ids';
import type { ID } from '@/core/model/types';
import { assetRepo } from '@/core/repo/assetRepo';

/** Maximum accepted image size. Larger files would make IndexedDB writes and reloads sluggish. */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/**
 * Object-URL cache for stored images. A URL is created once per asset per session and kept for
 * the page lifetime (revoking while an <img> may still be re-rendered would flash broken
 * images); the browser releases all of them on unload.
 */
const urls = new Map<ID, Promise<string | null>>();

export function getAssetUrl(assetId: ID): Promise<string | null> {
  let hit = urls.get(assetId);
  if (!hit) {
    hit = assetRepo
      .get(assetId)
      .then((asset) => (asset ? URL.createObjectURL(asset.blob) : null))
      .catch(() => null);
    urls.set(assetId, hit);
  }
  return hit;
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

/** Stores the file and returns the new asset id. Throws `RangeError` when over the size limit. */
export async function storeImage(file: File, pageId: ID): Promise<ID> {
  if (file.size > MAX_IMAGE_BYTES) throw new RangeError('image too large');
  const id = newId();
  await assetRepo.put({
    id,
    pageId,
    name: file.name,
    type: file.type,
    size: file.size,
    blob: file,
    createdAt: Date.now(),
  });
  urls.set(id, Promise.resolve(URL.createObjectURL(file)));
  return id;
}

/** Images inserted in this session that still need their (required) alt text: focus the field. */
export const freshImages = new Set<string>();
