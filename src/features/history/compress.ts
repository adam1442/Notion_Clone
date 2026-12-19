/** gzip helpers built on CompressionStream (WebView2 has it). When it is missing the blob is stored plain (`gz: false`). */
export const canCompress = (): boolean => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream as unknown as ReadableStream).arrayBuffer());
}

export const gzip = (d: Uint8Array): Promise<Uint8Array> => pipe(d, new CompressionStream('gzip'));
export const gunzip = (d: Uint8Array): Promise<Uint8Array> => pipe(d, new DecompressionStream('gzip'));
