import { crc32 } from '../packaging/kplugin';

export interface RawEntry {
  name: string;
  data?: Uint8Array | string;
  /** Overrides what the central directory claims. */
  claimSize?: number;
  claimCrc?: number;
  unixMode?: number;
  flags?: number;
  method?: number;
  deflated?: Uint8Array;
  claimCompressed?: number;
}

const enc = new TextEncoder();

/** Hand-rolled ZIP writer that can produce archives `writeKPlugin` never would (hostile names, lying headers…). */
export function rawZip(entries: RawEntry[], opts: { rawNames?: boolean } = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (n: number): number[] => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  for (const e of entries) {
    const data = typeof e.data === 'string' ? enc.encode(e.data) : (e.data ?? new Uint8Array());
    const stored = e.deflated ?? data;
    const method = e.method ?? (e.deflated ? 8 : 0);
    const name = enc.encode(e.name);
    const flags = e.flags ?? 0x800;
    const crc = e.claimCrc ?? crc32(data);
    const size = e.claimSize ?? data.length;
    const compressed = e.claimCompressed ?? stored.length;
    const local = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(flags), ...u16(method), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(compressed), ...u32(size), ...u16(name.length), ...u16(0), ...name]);
    chunks.push(local, stored);
    const madeBy = e.unixMode !== undefined ? (3 << 8) | 20 : 20;
    const attrs = e.unixMode !== undefined ? e.unixMode << 16 : 0;
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(madeBy), ...u16(20), ...u16(flags), ...u16(method), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(compressed), ...u32(size), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(attrs), ...u32(offset), ...name]));
    offset += local.length + stored.length;
  }
  void opts;
  const cd = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(cd), ...u32(offset), ...u16(0)]);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
