import type { SignatureVerdict } from './pipeline';

/**
 * Reserved signature slot: Ed25519 over the raw SHA-256 digest of the package, key = `publisher.publicKey` (base64, 32 B),
 * signature = `ed25519:<base64>`. Verification uses WebCrypto; if the runtime (an older WebView2) does not implement Ed25519
 * the verdict is `unsupported` and the UI says "unverified" — we never pretend.
 */
function fromBase64(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export async function verifyEd25519Signature(args: { digest: Uint8Array; signature: string; publicKey?: string }): Promise<SignatureVerdict> {
  if (!args.publicKey || !args.signature.startsWith('ed25519:')) return 'unsupported';
  const sig = fromBase64(args.signature.slice('ed25519:'.length));
  const key = fromBase64(args.publicKey);
  if (!sig || !key || sig.length !== 64 || key.length !== 32) return 'invalid';
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return 'unsupported';
    const imported = await subtle.importKey('raw', key as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    return (await subtle.verify({ name: 'Ed25519' }, imported, sig as BufferSource, args.digest as BufferSource)) ? 'valid' : 'invalid';
  } catch (e) {
    // `NotSupportedError` = this WebView has no Ed25519. Anything else is a malformed key/signature.
    return e instanceof Error && e.name === 'NotSupportedError' ? 'unsupported' : 'invalid';
  }
}
