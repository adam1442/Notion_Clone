/** 53-bit string hash (cyrb53) → 14 hex chars. Used for folder names (workspace / path); not security relevant. */
export function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Content hash for de-duplication: SHA-256 when WebCrypto exists, otherwise a double cyrb53 of the bytes (still 112 bit). */
export async function contentHash(data: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', data.slice())));
    } catch {
      /* fall through */
    }
  }
  let s = '';
  for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, Math.min(data.length, i + 8192)));
  return `f-${cyrb53(s, 1)}${cyrb53(s, 2)}${data.length.toString(16)}`;
}
