import type * as M from 'monaco-editor';
import { throttle } from '@/core/async';
import { Emitter } from '@/core/events';
import { SEMANTIC_LEGEND, tagLanguage } from '@/features/editor/monaco/semanticLegend';
import { remapSemanticTokens } from '../semanticLegend';
import type { SemanticTokens, SemanticTokensDelta } from '../types';
import { getDocState } from '@/features/editor/service/documents';
import { coreToken, guard, modelPath, textDocument, toLspRange, wireUri } from './convert';
import { combine, type Adapter } from './context';

interface Cached {
  resultId?: string;
  raw: number[];
}

function applyDelta(raw: number[], d: SemanticTokensDelta): number[] {
  const out = raw.slice();
  for (const e of [...d.edits].sort((a, b) => b.start - a.start)) out.splice(e.start, e.deleteCount, ...(e.data ?? []));
  return out;
}

/** Semantic tokens (full + delta + range). The server legend is normalized once; tokens are remapped on every response. */
export const semanticTokensAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const caps = client.options('textDocument/semanticTokens/full', (c) => c.semanticTokensProvider);
  if (!caps) return { dispose() {} };
  const map = client.profile.normalizeLegend(caps.legend);
  // C#: drop the server's generic `keyword` tokens so the per-family Monarch colors stay visible (`keyword - control` is kept).
  const keywordType = SEMANTIC_LEGEND.tokenTypes.indexOf('keyword');
  const csharpMap = { ...map, types: map.types.map((t) => (t === keywordType ? -1 : t)) };
  const mapFor = (languageId: string) => (languageId === 'csharp' ? csharpMap : map);
  const cache = new Map<string, Cached>();
  const changed = new Emitter<void>();
  const fire = throttle(() => changed.fire(), 500);
  const offRefresh = client.onRefresh.event((k) => k === 'semanticTokens' && fire());
  const offClose = sync.onDidClose.event((m) => cache.delete(wireUri(m)));
  const legend = { tokenTypes: [...SEMANTIC_LEGEND.tokenTypes], tokenModifiers: [...SEMANTIC_LEGEND.tokenModifiers] };
  const ds: M.IDisposable[] = [{ dispose: offRefresh }, { dispose: offClose }];

  if (caps.full)
    ds.push(
      monaco.languages.registerDocumentSemanticTokensProvider([...languages], {
        getLegend: () => legend,
        onDidChange: (cb) => ({ dispose: changed.event(cb) }),
        async provideDocumentSemanticTokens(model, lastResultId, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          if (!settings().semanticHighlighting || (getDocState(modelPath(model))?.large ?? 'normal') !== 'normal') return null;
          const uri = wireUri(model);
          const prev = cache.get(uri);
          let raw: number[] | null = null;
          let resultId: string | undefined;
          if (prev?.resultId && lastResultId && client.supports('textDocument/semanticTokens/full/delta')) {
            const res = await guard(client.request<SemanticTokens | SemanticTokensDelta | null>('textDocument/semanticTokens/full/delta', { textDocument: { uri }, previousResultId: prev.resultId }, coreToken(token)), null, 'semanticTokens/delta');
            if (res) {
              if ('edits' in res) raw = applyDelta(prev.raw, res);
              else raw = res.data;
              resultId = res.resultId;
            }
          }
          if (!raw) {
            const res = await guard(client.request<SemanticTokens | null>('textDocument/semanticTokens/full', { textDocument: { uri } }, coreToken(token)), null, 'semanticTokens');
            if (!res) return null;
            raw = res.data;
            resultId = res.resultId;
          }
          // The document may have been closed while the request was in flight: do not re-add what onDidClose removed.
          if (sync.isOpen(model)) cache.set(uri, { resultId, raw });
          return { resultId, data: tagLanguage(remapSemanticTokens(raw, mapFor(model.getLanguageId())), model.getLanguageId()) };
        },
        releaseDocumentSemanticTokens() {},
      }),
    );

  if (caps.range)
    ds.push(
      monaco.languages.registerDocumentRangeSemanticTokensProvider([...languages], {
        getLegend: () => legend,
        onDidChange: (cb) => ({ dispose: changed.event(cb) }),
        async provideDocumentRangeSemanticTokens(model, range, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          if (!settings().semanticHighlighting) return null;
          const res = await guard(client.request<SemanticTokens | null>('textDocument/semanticTokens/range', { textDocument: textDocument(model), range: toLspRange(range) }, coreToken(token)), null, 'semanticTokens/range');
          return res ? { data: tagLanguage(remapSemanticTokens(res.data, mapFor(model.getLanguageId())), model.getLanguageId()) } : null;
        },
      }),
    );
  return combine(...ds);
};
