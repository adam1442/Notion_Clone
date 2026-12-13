/**
 * Snapshot payload codec. CompressionStream ('gzip') is used when the platform has it (all current
 * browsers and Node 18+); otherwise the JSON text is stored as is. Document JSON is highly repetitive,
 * so gzip typically cuts it by ~85-90 %, which is what makes keeping dozens of versions per page cheap.
 * Why not fflate as a fallback: it would add to the initial bundle, and the uncompressed path is only hit
 * on very old engines.
 */

export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export interface Encoded {
  enc: 'gzip' | 'json';
  data: Uint8Array | string;
}

function canCompress(): boolean {
  return typeof CompressionStream === 'function' && typeof Response === 'function';
}

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

async function pipe(bytes: Uint8Array, transform: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = streamOf(bytes).pipeThrough(transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeJson(json: string): Promise<Encoded> {
  if (canCompress()) {
    try {
      return { enc: 'gzip', data: await pipe(new TextEncoder().encode(json), new CompressionStream('gzip')) };
    } catch {
      /* fall through to the uncompressed representation */
    }
  }
  return { enc: 'json', data: json };
}

export async function decodeJson(enc: Encoded['enc'], data: Uint8Array | string): Promise<string> {
  if (enc === 'json' || typeof data === 'string') return typeof data === 'string' ? data : new TextDecoder().decode(data);
  if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream unavailable');
  return new TextDecoder().decode(await pipe(data, new DecompressionStream('gzip')));
}
