import { getPluginHost } from '@/plugins';

/** MIME type by extension for package images. */
export function imageMime(path: string): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      // Shown through <img> only: scripts in an SVG never run there.
      return 'image/svg+xml';
    default:
      return null;
  }
}

const decoder = new TextDecoder('utf-8');

export async function readPluginText(id: string, path: string): Promise<string | null> {
  try {
    const host = await getPluginHost();
    return decoder.decode(await host.readAsset(id, path));
  } catch {
    return null;
  }
}

export async function readPluginBytes(id: string, path: string): Promise<Uint8Array | null> {
  try {
    const host = await getPluginHost();
    return await host.readAsset(id, path);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------------------------- icons */

const ICON_CACHE_LIMIT = 256;
/** `id@version` → blob URL (or null when the plugin has no usable icon). Insertion order = LRU order. */
const iconCache = new Map<string, Promise<string | null>>();

function evictOldIcons(): void {
  while (iconCache.size > ICON_CACHE_LIMIT) {
    const oldest = iconCache.keys().next().value;
    if (oldest === undefined) return;
    const entry = iconCache.get(oldest);
    iconCache.delete(oldest);
    void entry?.then((url) => url && URL.revokeObjectURL(url));
  }
}

/** Blob URL of a plugin's icon; cached per version. Resolves `null` if the icon is missing or broken (the UI draws a tile). */
export function loadPluginIcon(id: string, version: string, iconPath: string): Promise<string | null> {
  const key = `${id}@${version}`;
  const cached = iconCache.get(key);
  if (cached) {
    iconCache.delete(key);
    iconCache.set(key, cached);
    return cached;
  }
  const mime = imageMime(iconPath);
  const promise = (async (): Promise<string | null> => {
    if (!mime) return null;
    const bytes = await readPluginBytes(id, iconPath);
    return bytes && bytes.length > 0 ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })) : null;
  })();
  iconCache.set(key, promise);
  evictOldIcons();
  return promise;
}

export function forgetPluginIcons(id: string): void {
  for (const key of Array.from(iconCache.keys())) {
    if (!key.startsWith(`${id}@`)) continue;
    const entry = iconCache.get(key);
    iconCache.delete(key);
    void entry?.then((url) => url && URL.revokeObjectURL(url));
  }
}
