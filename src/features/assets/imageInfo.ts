/** Reads pixel dimensions from the first bytes of an image file without decoding it. */
export interface Dim { w: number; h: number }

export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'ico', 'webp'] as const;
export const FONT_EXTS = ['ttf', 'otf'] as const;
export const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', ico: 'image/x-icon', webp: 'image/webp', svg: 'image/svg+xml' };

const u16be = (b: Uint8Array, i: number): number => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number): number => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u16le = (b: Uint8Array, i: number): number => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number): number => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

function jpeg(b: Uint8Array): Dim | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: u16be(b, i + 5), w: u16be(b, i + 7) };
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
    i += 2 + u16be(b, i + 2);
  }
  return null;
}

function webp(b: Uint8Array): Dim | null {
  const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
  if (tag === 'VP8X') return { w: u24le(b, 24) + 1, h: u24le(b, 27) + 1 };
  if (tag === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  if (tag === 'VP8 ') return { w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
  return null;
}

export function readDimensions(bytes: Uint8Array, ext: string): Dim | null {
  const b = bytes;
  try {
    if (ext === 'png' && b.length > 24 && b[1] === 0x50) return { w: u32be(b, 16), h: u32be(b, 20) };
    if (ext === 'gif' && b.length > 10) return { w: u16le(b, 6), h: u16le(b, 8) };
    if (ext === 'bmp' && b.length > 26) return { w: Math.abs(new DataView(b.buffer, b.byteOffset).getInt32(18, true)), h: Math.abs(new DataView(b.buffer, b.byteOffset).getInt32(22, true)) };
    if ((ext === 'jpg' || ext === 'jpeg') && b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
    if (ext === 'ico' && b.length > 8) return { w: b[6] || 256, h: b[7] || 256 };
    if (ext === 'webp' && b.length > 30 && b[0] === 0x52) return webp(b);
  } catch { /* fall through */ }
  return null;
}

/** width/height/viewBox of an SVG text (first 2 KB). */
export function svgDimensions(text: string): Dim | null {
  const head = text.slice(0, 2048);
  const num = (n: string | undefined): number => (n ? parseFloat(n) : NaN);
  const w = num(/\swidth\s*=\s*["']([\d.]+)/i.exec(head)?.[1]);
  const h = num(/\sheight\s*=\s*["']([\d.]+)/i.exec(head)?.[1]);
  if (w > 0 && h > 0) return { w, h };
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(head);
  return vb ? { w: parseFloat(vb[1]), h: parseFloat(vb[2]) } : null;
}

export const fmtSize = (n: number): string => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
