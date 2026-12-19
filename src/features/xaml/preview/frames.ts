/**
 * LSP-style framing (`Content-Length: n\r\n\r\n<utf-8 json>`) for the preview host.
 * The Rust side frames LSP/DAP traffic itself (`platform/tauri/lsp.ts` only moves whole messages), but the host is spawned through the
 * generic `ProcessService`, so the same wire format is implemented here once (D-25B-1).
 */
export const MAX_FRAME_BYTES = 64 * 1024 * 1024;
export const MAX_HEADER_BYTES = 8 * 1024;

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

export function encodeFrame(json: string): Uint8Array {
  const body = enc.encode(json);
  const head = enc.encode(`Content-Length: ${body.length}\r\n\r\n`);
  const out = new Uint8Array(head.length + body.length);
  out.set(head, 0);
  out.set(body, head.length);
  return out;
}

export class FrameError extends Error {}

/** Incremental decoder. Chunks are kept in a list while a large body arrives (no quadratic re-concatenation). */
export class FrameDecoder {
  private chunks: Uint8Array[] = [];
  private size = 0;
  private headerLen = 0;
  private need = -1;

  push(chunk: Uint8Array): string[] {
    this.chunks.push(chunk);
    this.size += chunk.length;
    const out: string[] = [];
    for (;;) {
      if (this.need < 0 && !this.readHeader()) break;
      if (this.size < this.need) break;
      const all = this.flatten();
      out.push(dec.decode(all.subarray(this.headerLen, this.need)));
      const rest = all.subarray(this.need);
      this.chunks = rest.length ? [rest] : [];
      this.size = rest.length;
      this.need = -1;
    }
    return out;
  }

  reset(): void {
    this.chunks = [];
    this.size = 0;
    this.need = -1;
  }

  private flatten(): Uint8Array {
    if (this.chunks.length === 1) return this.chunks[0];
    const all = new Uint8Array(this.size);
    let o = 0;
    for (const c of this.chunks) {
      all.set(c, o);
      o += c.length;
    }
    this.chunks = [all];
    return all;
  }

  private readHeader(): boolean {
    if (this.size === 0) return false;
    const all = this.flatten();
    const limit = Math.min(all.length, MAX_HEADER_BYTES + 4);
    let end = -1;
    for (let i = 0; i + 3 < limit; i++) {
      if (all[i] === 13 && all[i + 1] === 10 && all[i + 2] === 13 && all[i + 3] === 10) {
        end = i;
        break;
      }
    }
    if (end < 0) {
      if (all.length > MAX_HEADER_BYTES) throw new FrameError('Header block exceeds 8 KB');
      return false;
    }
    const m = /content-length:\s*(\d+)/i.exec(dec.decode(all.subarray(0, end)));
    if (!m) throw new FrameError('Missing Content-Length');
    const len = Number(m[1]);
    if (!Number.isFinite(len) || len > MAX_FRAME_BYTES) throw new FrameError(`Frame too large (${m[1]} bytes)`);
    this.headerLen = end + 4;
    this.need = this.headerLen + len;
    return true;
  }
}
