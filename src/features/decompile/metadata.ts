import type * as M from 'monaco-editor';
import { createLogger } from '@/core/log';
import { getSetting } from '@/features/settings/api';
import { SOURCE_GENERATED_REQUESTS, SOURCE_GENERATED_SCHEME } from '@/features/generated/serverDocs';
import { putVirtual, fnv1a, safeName } from './cache';
import { openVirtualDoc, registerVirtualMeta, type VirtualMeta } from './virtualDocs';

const log = createLogger('decompile.metadata');

/**
 * Language-server metadata documents.
 * Server-specific request names live in `METADATA_REQUESTS` (kept here next to the profiles' knowledge):
 *  - csharp-ls: custom `csharp/metadata` → `{ source }` (documented by the csharp-ls project; ⏭ verify on device)
 *  - LSP 3.18 `workspace/textDocumentContent` → `{ text }`
 *  - Roslyn (Microsoft.CodeAnalysis.LanguageServer) normally returns a plain `file:` URI inside a `MetadataAsSource`
 *    temp folder, which needs no request (the path is simply opened read-only).
 */
export const METADATA_REQUESTS: { method: string; params: (uri: string) => unknown; pick: (res: unknown) => string | null }[] = [
  { method: 'csharp/metadata', params: (uri) => ({ textDocument: { uri } }), pick: (r) => (typeof (r as { source?: unknown } | null)?.source === 'string' ? (r as { source: string }).source : null) },
  { method: 'workspace/textDocumentContent', params: (uri) => ({ uri }), pick: (r) => (typeof (r as { text?: unknown } | null)?.text === 'string' ? (r as { text: string }).text : null) },
  ...SOURCE_GENERATED_REQUESTS,
];

export const isServerMetadataUri = (uri: string): boolean => /^csharp:/i.test(uri) || (SOURCE_GENERATED_SCHEME.test(uri) && getSetting<boolean>('generated.serverDocuments') !== false);

export interface UriDoc { meta: VirtualMeta; text: string; member?: string }
const uriDocs = new Map<string, UriDoc>();
const models = new Map<string, M.editor.ITextModel>();
const textByUri = new Map<string, string>();

export const KK_SCHEME = 'kk-metadata';

/** Creates (or reuses) a Monaco model for `kk-metadata://…` so peek widgets work; at most 24 stay alive. */
export function registerUriDoc(monaco: typeof M, key: string, name: string, doc: UriDoc): M.Uri {
  const uri = monaco.Uri.from({ scheme: KK_SCHEME, authority: doc.meta.origin, path: `/${key}/${safeName(name)}` });
  const k = uri.toString();
  uriDocs.set(k, doc);
  if (!models.has(k) && !monaco.editor.getModel(uri)) {
    if (models.size >= 24) { const [old, m] = models.entries().next().value as [string, M.editor.ITextModel]; m.dispose(); models.delete(old); uriDocs.delete(old); }
    models.set(k, monaco.editor.createModel(doc.text, 'csharp', uri));
  }
  return uri;
}

export const getUriDoc = (uri: M.Uri): UriDoc | undefined => uriDocs.get(uri.toString());

export async function fetchMetadataText(uri: string): Promise<string | null> {
  const cached = textByUri.get(uri);
  if (cached) return cached;
  const { LspService } = await import('@/features/lsp/service');
  for (const r of METADATA_REQUESTS) {
    try {
      const text = r.pick(await LspService.rawRequest<unknown>(r.method, r.params(uri)));
      if (text) {
        if (textByUri.size > 40) textByUri.delete(textByUri.keys().next().value as string);
        textByUri.set(uri, text);
        return text;
      }
    } catch (e) {
      log.debug(`${r.method} failed`, e);
    }
  }
  return null;
}

const decodeSeg = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** Replaces `csharp:/…` locations by `kk-metadata:` ones (text fetched from the server). Failed ones are dropped. */
export async function rewriteMetadataLocations<T extends { uri?: string; targetUri?: string }>(monaco: typeof M, arr: T[]): Promise<T[]> {
  if (!arr.some((l) => isServerMetadataUri(l.uri ?? l.targetUri ?? ''))) return arr;
  const out: T[] = [];
  for (const l of arr) {
    const wire = l.uri ?? l.targetUri ?? '';
    if (!isServerMetadataUri(wire)) { out.push(l); continue; }
    if (!getSetting<boolean>('decompile.serverFirst')) continue;
    const text = await fetchMetadataText(wire);
    if (!text) continue;
    const name = decodeSeg(wire.split('/').pop() ?? 'Metadata.cs');
    const path = await putVirtual(wire.slice(0, wire.lastIndexOf('/')), name, text);
    const meta: VirtualMeta = { path, title: name, origin: 'server', sourceUri: wire };
    registerVirtualMeta(meta);
    const uri = registerUriDoc(monaco, fnv1a(wire), name, { meta, text });
    out.push({ ...l, ...(l.uri !== undefined ? { uri: uri.toString() } : { targetUri: uri.toString() }) });
  }
  return out;
}

/** Monaco editor-opener hook for `kk-metadata:` resources. */
export async function openMetadataResource(resource: M.Uri, sel?: Partial<M.IRange> & Partial<M.IPosition>): Promise<boolean> {
  const doc = getUriDoc(resource);
  if (!doc) return false;
  const line = sel?.startLineNumber ?? sel?.lineNumber;
  await openVirtualDoc(doc.meta, { text: doc.text, member: doc.member, line });
  return true;
}
