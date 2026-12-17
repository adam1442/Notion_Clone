import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { coreToken, fromLspRange, fromLspRangeIn, guard, textDocument, toLspPos, toLspRange, wireUri } from './convert';
import { combine, type Adapter } from './context';
import { symbolKind } from './kinds';
import type { CodeLens, DocumentLink, DocumentSymbol, FoldingRange, LinkedEditingRangesResult, SelectionRange, SymbolInformation } from '../types';
import { symbolStore } from '../stores/symbolStore';

export function toMonacoSymbols(monaco: typeof M, res: (DocumentSymbol | SymbolInformation)[]): M.languages.DocumentSymbol[] {
  const tag = (t?: number[]): M.languages.SymbolTag[] => (t?.includes(1) ? [monaco.languages.SymbolTag.Deprecated] : []);
  const conv = (s: DocumentSymbol): M.languages.DocumentSymbol => ({
    name: s.name, detail: s.detail ?? '', kind: symbolKind(monaco, s.kind), tags: tag(s.tags as number[] | undefined),
    range: fromLspRange(s.range), selectionRange: fromLspRange(s.selectionRange), children: s.children?.map(conv),
  });
  return res.map((s) =>
    'selectionRange' in s
      ? conv(s)
      : { name: s.name, detail: '', containerName: s.containerName, kind: symbolKind(monaco, s.kind), tags: tag(s.tags as number[] | undefined), range: fromLspRange(s.location.range), selectionRange: fromLspRange(s.location.range) },
  );
}

/** documentSymbol, folding, selection ranges, links, linked editing, code lens. */
export const structureAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const langs = [...languages];
  const l = monaco.languages;
  const ds: M.IDisposable[] = [];
  const change = (m: M.editor.ITextModel): void => symbolStore.invalidate(wireUri(m));
  ds.push({ dispose: sync.onDidChange.event(change) }, { dispose: sync.onDidClose.event(change) });

  if (client.supports('textDocument/documentSymbol'))
    ds.push(
      l.registerDocumentSymbolProvider(langs, {
        displayName: 'Language server',
        async provideDocumentSymbols(model, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          const res = await guard(client.request<(DocumentSymbol | SymbolInformation)[] | null>('textDocument/documentSymbol', { textDocument: textDocument(model) }, coreToken(token)), null, 'documentSymbol');
          if (res) symbolStore.set(wireUri(model), res);
          return res ? toMonacoSymbols(monaco, res) : [];
        },
      }),
    );

  if (client.supports('textDocument/foldingRange'))
    ds.push(
      l.registerFoldingRangeProvider(langs, {
        async provideFoldingRanges(model, _ctx, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          const res = await guard(client.request<FoldingRange[] | null>('textDocument/foldingRange', { textDocument: textDocument(model) }, coreToken(token)), null, 'folding');
          return res?.map((r) => ({
            start: r.startLine + 1, end: r.endLine + 1,
            kind: r.kind === 'comment' ? l.FoldingRangeKind.Comment : r.kind === 'imports' ? l.FoldingRangeKind.Imports : r.kind === 'region' ? l.FoldingRangeKind.Region : undefined,
          }));
        },
      }),
    );

  if (client.supports('textDocument/selectionRange'))
    ds.push(
      l.registerSelectionRangeProvider(langs, {
        async provideSelectionRanges(model, positions, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          const res = await guard(client.request<SelectionRange[] | null>('textDocument/selectionRange', { textDocument: textDocument(model), positions: positions.map(toLspPos) }, coreToken(token)), null, 'selectionRange');
          return (res ?? []).map((sr) => {
            const chain: M.languages.SelectionRange[] = [];
            for (let cur: SelectionRange | undefined = sr; cur; cur = cur.parent) chain.push({ range: fromLspRangeIn(model, cur.range) });
            return chain;
          });
        },
      }),
    );

  if (client.supports('textDocument/documentLink'))
    ds.push(
      l.registerLinkProvider(langs, {
        async provideLinks(model, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          const res = await guard(client.request<DocumentLink[] | null>('textDocument/documentLink', { textDocument: textDocument(model) }, coreToken(token)), null, 'documentLink');
          return { links: (res ?? []).filter((x) => x.target).map((x) => ({ range: fromLspRangeIn(model, x.range), url: x.target, tooltip: x.tooltip })) };
        },
      }),
    );

  if (client.supports('textDocument/linkedEditingRange'))
    ds.push(
      l.registerLinkedEditingRangeProvider(langs, {
        async provideLinkedEditingRanges(model, position, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          const res = await guard(client.request<LinkedEditingRangesResult | null>('textDocument/linkedEditingRange', { textDocument: textDocument(model), position: toLspPos(position) }, coreToken(token)), null, 'linkedEditing');
          return res ? { ranges: res.ranges.map((r) => fromLspRangeIn(model, r)), wordPattern: res.wordPattern ? new RegExp(res.wordPattern) : undefined } : null;
        },
      }),
    );

  if (client.supports('textDocument/codeLens')) {
    const changed = new Emitter<void>();
    ds.push(
      { dispose: client.onRefresh.event((k) => k === 'codeLens' && changed.fire()) },
      l.registerCodeLensProvider(langs, {
        onDidChange: (cb) => ({ dispose: changed.event(() => cb(undefined as never)) }),
        async provideCodeLenses(model, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          if (!settings().codeLens) return { lenses: [], dispose() {} };
          const res = await guard(client.request<CodeLens[] | null>('textDocument/codeLens', { textDocument: textDocument(model) }, coreToken(token)), null, 'codeLens');
          const lenses = (res ?? []).map((c) => ({ range: fromLspRange(c.range), command: c.command ? { id: 'kk.lsp.executeCommand', title: c.command.title, arguments: [c.command] } : undefined, ...({ lsp: c } as object) }));
          return { lenses, dispose() {} };
        },
        async resolveCodeLens(_model, lens, token) {
          const orig = (lens as unknown as { lsp?: CodeLens }).lsp;
          if (!orig || lens.command || !client.options('textDocument/codeLens', (c) => c.codeLensProvider)?.resolveProvider) return lens;
          const r = await guard(client.request<CodeLens>('codeLens/resolve', orig, coreToken(token)), null, 'codeLens/resolve');
          lens.command = r?.command ? { id: 'kk.lsp.executeCommand', title: r.command.title, arguments: [r.command] } : { id: '', title: '' };
          return lens;
        },
      }),
    );
  }
  void toLspRange;
  return combine(...ds);
};
