import type * as M from 'monaco-editor';
import { openDoc, releaseDoc } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { fromFileUri, normalize } from '@/platform/path';
import { coreToken, fromLspRange, guard, monacoUriOf, textDocument, toLspPos } from './convert';
import { combine, type Adapter } from './context';
import { getSetting } from '@/features/settings/api';
import { KK_SCHEME, openMetadataResource, rewriteMetadataLocations } from '@/features/decompile/metadata';
import type { DocumentHighlight, Location, LocationLink } from '../types';

type Locs = Location | Location[] | LocationLink[] | null;

/** Peek widgets need a Monaco model for each target; the document service keeps them alive briefly (10 s grace). */
export async function ensureModels(monaco: typeof M, uris: string[]): Promise<void> {
  const unique = Array.from(new Set(uris)).slice(0, 60);
  await Promise.all(
    unique.map(async (uri) => {
      if (!uri.startsWith('file:') || monaco.editor.getModel(monacoUriOf(monaco, uri))) return;
      try {
        const path = normalize(fromFileUri(uri));
        await openDoc(path);
        releaseDoc(path);
      } catch {
        /* file may have been deleted; the peek simply omits it */
      }
    }),
  );
}

const isLink = (l: Location | LocationLink): l is LocationLink => 'targetUri' in l;

export async function convertLocations(monaco: typeof M, res: Locs): Promise<(M.languages.Location | M.languages.LocationLink)[]> {
  if (!res) return [];
  const arr = await rewriteMetadataLocations(monaco, (Array.isArray(res) ? res : [res]) as (Location | LocationLink)[]);
  await ensureModels(monaco, arr.map((l) => (isLink(l) ? l.targetUri : l.uri)));
  return arr.map((l) =>
    isLink(l)
      ? {
          uri: monacoUriOf(monaco, l.targetUri),
          range: fromLspRange(l.targetRange),
          targetSelectionRange: fromLspRange(l.targetSelectionRange),
          originSelectionRange: l.originSelectionRange ? fromLspRange(l.originSelectionRange) : undefined,
        }
      : { uri: monacoUriOf(monaco, l.uri), range: fromLspRange(l.range) },
  );
}

/** Opens targets in other files through the tab system (Monaco only handles the current model by itself). */
export function installEditorOpener(monaco: typeof M): M.IDisposable {
  return monaco.editor.registerEditorOpener({
    async openCodeEditor(_source, resource, sel) {
      if (resource.scheme === KK_SCHEME) return openMetadataResource(resource, sel as (Partial<M.IRange> & Partial<M.IPosition>) | undefined);
      if (resource.scheme !== 'file') return false;
      const path = normalize(resource.path.replace(/^\/([A-Za-z]:)/, '$1'));
      const s = sel as (Partial<M.IRange> & Partial<M.IPosition>) | undefined;
      const line = s?.startLineNumber ?? s?.lineNumber;
      const column = s?.startColumn ?? s?.column;
      await EditorService.openFile(path, { line, column });
      return true;
    },
  });
}

export const navigationAdapter: Adapter = ({ monaco, client, languages, sync }) => {
  const langs = [...languages];
  const loc = (method: string) => async (model: M.editor.ITextModel, position: M.Position, token: M.CancellationToken) => {
    if (!client.supports(method)) return null;
    const res = await guard(client.request<Locs>(method, { textDocument: textDocument(model), position: toLspPos(position) }, coreToken(token)), null, method);
    const converted = await convertLocations(monaco, res);
    if (converted.length === 0 && method === 'textDocument/definition' && getSetting<boolean>('decompile.ilspyFallback')) {
      const { resolveWithIlspy } = await import('@/features/decompile/fallback');
      const hit = await resolveWithIlspy(monaco, model, position).catch(() => null);
      if (hit) return [{ uri: hit.uri, range: { startLineNumber: hit.line, startColumn: 1, endLineNumber: hit.line, endColumn: 1 } }];
    }
    return converted;
  };
  const l = monaco.languages;
  const ds = [
    l.registerDefinitionProvider(langs, { provideDefinition: loc('textDocument/definition') }),
    l.registerDeclarationProvider(langs, { provideDeclaration: loc('textDocument/declaration') }),
    l.registerTypeDefinitionProvider(langs, { provideTypeDefinition: loc('textDocument/typeDefinition') }),
    l.registerImplementationProvider(langs, { provideImplementation: loc('textDocument/implementation') }),
    l.registerReferenceProvider(langs, {
      async provideReferences(model, position, context, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
        const res = await guard(
          client.request<Location[] | null>('textDocument/references', { textDocument: textDocument(model), position: toLspPos(position), context: { includeDeclaration: context.includeDeclaration } }, coreToken(token)),
          null,
          'references',
        );
        return (await convertLocations(monaco, res)) as M.languages.Location[];
      },
    }),
    l.registerDocumentHighlightProvider(langs, {
      async provideDocumentHighlights(model, position, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
        const res = await guard(client.request<DocumentHighlight[] | null>('textDocument/documentHighlight', { textDocument: textDocument(model), position: toLspPos(position) }, coreToken(token)), null, 'highlight');
        return res?.map((h) => ({ range: fromLspRange(h.range), kind: h.kind === 3 ? l.DocumentHighlightKind.Write : h.kind === 2 ? l.DocumentHighlightKind.Read : l.DocumentHighlightKind.Text }));
      },
    }),
  ];
  return combine(...ds);
};
