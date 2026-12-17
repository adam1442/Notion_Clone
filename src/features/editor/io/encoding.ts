/**
 * Text encodings for the save/load pipeline.
 * - Detection: BOM → UTF-16 heuristic → strict UTF-8 → Windows-1256 (typical for legacy Iranian code bases).
 * - `TextEncoder` only produces UTF-8, so single-byte code pages are encoded through a reverse table that is generated
 *   once from `TextDecoder` (bytes 0–255), see `getSingleByteTable`.
 */

export type EncodingId = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1256' | 'windows-1252' | 'iso-8859-6';

export interface EncodingInfo {
  id: EncodingId;
  label: string;
}

export const ENCODINGS: readonly EncodingInfo[] = [
  { id: 'utf-8', label: 'UTF-8' },
  { id: 'utf-16le', label: 'UTF-16 LE' },
  { id: 'utf-16be', label: 'UTF-16 BE' },
  { id: 'windows-1256', label: 'Windows-1256 (Arabic/Persian)' },
  { id: 'windows-1252', label: 'Windows-1252 (Western)' },
  { id: 'iso-8859-6', label: 'ISO-8859-6 (Arabic)' },
];

export function encodingLabel(id: EncodingId, bom: boolean): string {
  const base = ENCODINGS.find((e) => e.id === id)?.label.split(' (')[0] ?? id;
  return bom && id !== 'windows-1256' ? `${base} with BOM` : base;
}

export interface DecodedText {
  text: string;
  encoding: EncodingId;
  bom: boolean;
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];

export function sniffBom(bytes: Uint8Array): { encoding: EncodingId; length: number } | null {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { encoding: 'utf-8', length: 3 };
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return { encoding: 'utf-16le', length: 2 };
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return { encoding: 'utf-16be', length: 2 };
  return null;
}

/** UTF-16 without BOM: ASCII-heavy text has NUL in every other byte. */
function sniffUtf16WithoutBom(bytes: Uint8Array): EncodingId | null {
  const n = Math.min(bytes.length, 4096) & ~1;
  if (n < 8) return null;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) even++;
    if (bytes[i + 1] === 0) odd++;
  }
  const pairs = n / 2;
  if (odd > pairs * 0.3 && even < pairs * 0.02) return 'utf-16le';
  if (even > pairs * 0.3 && odd < pairs * 0.02) return 'utf-16be';
  return null;
}

function isValidUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

function decodeAs(bytes: Uint8Array, encoding: EncodingId): string {
  return new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes);
}

export function decodeBytes(bytes: Uint8Array, forced?: EncodingId): DecodedText {
  const bom = sniffBom(bytes);
  if (forced) {
    const strip = bom && bom.encoding === forced ? bom.length : 0;
    return { text: decodeAs(bytes.subarray(strip), forced), encoding: forced, bom: strip > 0 };
  }
  if (bom) return { text: decodeAs(bytes.subarray(bom.length), bom.encoding), encoding: bom.encoding, bom: true };
  const u16 = sniffUtf16WithoutBom(bytes);
  if (u16) return { text: decodeAs(bytes, u16), encoding: u16, bom: false };
  if (isValidUtf8(bytes)) return { text: decodeAs(bytes, 'utf-8'), encoding: 'utf-8', bom: false };
  return { text: decodeAs(bytes, 'windows-1256'), encoding: 'windows-1256', bom: false };
}

const tableCache = new Map<EncodingId, Map<string, number>>();

/** Reverse (char → byte) table for a single-byte code page, built from the platform decoder. */
function getSingleByteTable(encoding: EncodingId): Map<string, number> {
  let table = tableCache.get(encoding);
  if (table) return table;
  table = new Map();
  const all = new Uint8Array(256);
  for (let i = 0; i < 256; i++) all[i] = i;
  const decoded = new TextDecoder(encoding).decode(all);
  for (let i = 0; i < decoded.length && i < 256; i++) {
    const ch = decoded[i];
    if (ch !== '\ufffd' && !table.has(ch)) table.set(ch, i);
  }
  tableCache.set(encoding, table);
  return table;
}

export interface EncodeResult {
  bytes: Uint8Array;
  /** Characters that could not be represented and were written as `?`. */
  lossy: number;
  /** Characters replaced by their closest legacy-codepage equivalent (Persian ی→ي, ک→ك in Windows-1256 / ISO-8859-6). */
  substituted?: number;
}

/** Persian letters that legacy Arabic code pages lack; they are conventionally written with the Arabic forms. */
const LEGACY_ARABIC_SUBSTITUTES: Record<string, string> = { '\u06CC': '\u064A', '\u06A9': '\u0643', '\u06C0': '\u0647' };

function encodeUtf16(text: string, littleEndian: boolean, bom: boolean): Uint8Array {
  const off = bom ? 2 : 0;
  const out = new Uint8Array(off + text.length * 2);
  if (bom) {
    out[0] = littleEndian ? 0xff : 0xfe;
    out[1] = littleEndian ? 0xfe : 0xff;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const p = off + i * 2;
    out[p] = littleEndian ? c & 0xff : c >> 8;
    out[p + 1] = littleEndian ? c >> 8 : c & 0xff;
  }
  return out;
}

export function encodeText(text: string, encoding: EncodingId, bom: boolean): EncodeResult {
  if (encoding === 'utf-16le' || encoding === 'utf-16be') return { bytes: encodeUtf16(text, encoding === 'utf-16le', bom), lossy: 0 };
  if (encoding === 'utf-8') {
    const body = new TextEncoder().encode(text);
    if (!bom) return { bytes: body, lossy: 0 };
    const out = new Uint8Array(3 + body.length);
    out.set(UTF8_BOM);
    out.set(body, 3);
    return { bytes: out, lossy: 0 };
  }
  const table = getSingleByteTable(encoding);
  const out = new Uint8Array(text.length);
  let n = 0;
  let lossy = 0;
  let substituted = 0;
  const arabicPage = encoding === 'windows-1256' || encoding === 'iso-8859-6';
  for (let i = 0; i < text.length; i++) {
    let b = table.get(text[i]);
    if (b === undefined && arabicPage) {
      const alt = LEGACY_ARABIC_SUBSTITUTES[text[i]];
      b = alt === undefined ? undefined : table.get(alt);
      if (b !== undefined) substituted++;
    }
    if (b === undefined) {
      out[n++] = 0x3f;
      lossy++;
    } else out[n++] = b;
  }
  return { bytes: out.subarray(0, n), lossy, substituted };
}

/** Arabic-script detection shared by PersianAwareness and the status bar. */
export const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
