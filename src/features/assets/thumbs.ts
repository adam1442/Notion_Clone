import { platform } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { normalizeKey } from '@/platform/path';
import { MIME, fmtSize, readDimensions, svgDimensions, type Dim } from './imageInfo';

export interface Thumb { url: string; dim: Dim | null; bytes: number }
export type ThumbResult = Thumb | { skipped: string };

const MAX_THUMBS = 300;
const cache = new Map<string, Thumb>();
const dims = new Map<string, Dim | null>();
let active = 0;
const waiting: (() => void)[] = [];

const extOf = (p: string): string => p.slice(p.lastIndexOf('.') + 1).toLowerCase();

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

function remember(key: string, t: Thumb): void {
  cache.set(key, t);
  while (cache.size > MAX_THUMBS) {
    const [k, v] = cache.entries().next().value as [string, Thumb];
    URL.revokeObjectURL(v.url);
    cache.delete(k);
  }
}

/** Downscales to fit `max` px, never decoding more than needed (resize happens inside createImageBitmap for rasters). */
async function render(bytes: Uint8Array, ext: string, dim: Dim | null, max: number): Promise<Blob> {
  const blob = new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' });
  const scale = dim ? Math.min(1, max / Math.max(dim.w, dim.h)) : 1;
  const w = dim ? Math.max(1, Math.round(dim.w * scale)) : max;
  const h = dim ? Math.max(1, Math.round(dim.h * scale)) : max;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas');
  if (ext === 'svg') {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const s = Math.min(max / (img.naturalWidth || max), max / (img.naturalHeight || max));
      canvas.width = Math.max(1, Math.round((img.naturalWidth || max) * s));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || max) * s));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } finally { URL.revokeObjectURL(url); }
  } else {
    const bmp = dim && scale < 1 ? await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }) : await createImageBitmap(blob);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    canvas.width = Math.max(1, Math.round(bmp.width * s));
    canvas.height = Math.max(1, Math.round(bmp.height * s));
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
  }
  return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));
}

async function load(path: string, max: number): Promise<{ bytes: Uint8Array; ext: string; dim: Dim | null } | { skipped: string }> {
  const fs = platform().fs;
  const st = await fs.stat(path);
  if (!st) return { skipped: 'missing' };
  const limit = getSetting<number>('assets.maxImageMB') * 1048576;
  if (st.size > limit) return { skipped: `larger than ${fmtSize(limit)}` };
  const ext = extOf(path);
  const bytes = await fs.readBytes(path);
  const dim = ext === 'svg' ? svgDimensions(new TextDecoder().decode(bytes.subarray(0, 2048))) : readDimensions(bytes, ext);
  dims.set(normalizeKey(path), dim);
  void max;
  return { bytes, ext, dim };
}

/** Lazy thumbnail (object URL) from the bounded LRU; at most two decodes run at once. */
export async function getThumb(path: string, mtimeMs: number, max = 64): Promise<ThumbResult> {
  const key = `${normalizeKey(path)}|${mtimeMs}|${max}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  return slot(async () => {
    try {
      const r = await load(path, max);
      if ('skipped' in r) return r;
      const png = await render(r.bytes, r.ext, r.dim, max);
      const t: Thumb = { url: URL.createObjectURL(png), dim: r.dim, bytes: r.bytes.length };
      remember(key, t);
      return t;
    } catch (e) {
      return { skipped: e instanceof Error ? e.message : 'cannot decode' };
    }
  });
}

/** `data:` URI (≤ 256 px) for Markdown hovers – CSP allows `img-src data:`. Not cached (hover is occasional). */
export async function getDataUri(path: string, max = 256): Promise<{ uri: string; dim: Dim | null; bytes: number } | { skipped: string }> {
  return slot(async () => {
    try {
      const r = await load(path, max);
      if ('skipped' in r) return r;
      const png = await render(r.bytes, r.ext, r.dim, Math.min(256, max));
      const buf = new Uint8Array(await png.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { uri: `data:image/png;base64,${btoa(s)}`, dim: r.dim, bytes: r.bytes.length };
    } catch (e) {
      return { skipped: e instanceof Error ? e.message : 'cannot decode' };
    }
  });
}

export const cachedDims = (path: string): Dim | null | undefined => dims.get(normalizeKey(path));
export const thumbCacheSize = (): number => cache.size;
export function clearThumbs(): void {
  for (const v of cache.values()) URL.revokeObjectURL(v.url);
  cache.clear();
  dims.clear();
}
