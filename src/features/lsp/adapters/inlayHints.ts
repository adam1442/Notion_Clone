import type * as M from 'monaco-editor';
import { throttle } from '@/core/async';
import { Emitter } from '@/core/events';
import { coreToken, fromLspPos, fromLspRange, guard, textDocument, toLspRange, toSingleMarkdown } from './convert';
import { combine, type Adapter } from './context';
import type { InlayHint } from '../types';

export const inlayHintsAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const changed = new Emitter<void>();
  const fire = throttle(() => changed.fire(), 500);
  const off = client.onRefresh.event((k) => k === 'inlayHint' && fire());
  const originals = new WeakMap<M.languages.InlayHint, InlayHint>();
  const label = (l: InlayHint['label']): M.languages.InlayHint['label'] =>
    typeof l === 'string' ? l : l.map((p) => ({ label: p.value, tooltip: toSingleMarkdown(p.tooltip as never), location: p.location ? { uri: monaco.Uri.parse(p.location.uri), range: fromLspRange(p.location.range) } : undefined }));
  const provider = monaco.languages.registerInlayHintsProvider([...languages], {
    onDidChangeInlayHints: (cb) => ({ dispose: changed.event(() => cb()) }),
    async provideInlayHints(model, range, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
      const s = settings();
      if (!(s.inlayParameterNames || s.inlayVariableTypes || s.inlayLambdaParameterTypes || s.inlayImplicitObjectCreation)) return { hints: [], dispose() {} };
      const res = await guard(client.request<InlayHint[] | null>('textDocument/inlayHint', { textDocument: textDocument(model), range: toLspRange(range) }, coreToken(token)), null, 'inlayHint');
      const hints = (res ?? []).map((h) => {
        const out: M.languages.InlayHint = {
          label: label(h.label), position: fromLspPos(h.position), kind: h.kind === 1 ? monaco.languages.InlayHintKind.Type : h.kind === 2 ? monaco.languages.InlayHintKind.Parameter : undefined,
          paddingLeft: h.paddingLeft, paddingRight: h.paddingRight, tooltip: toSingleMarkdown(h.tooltip as never),
          textEdits: h.textEdits?.map((e) => ({ range: fromLspRange(e.range), text: e.newText })),
        };
        originals.set(out, h);
        return out;
      });
      return { hints, dispose() {} };
    },
    async resolveInlayHint(hint, token) {
      const o = originals.get(hint);
      if (!o || !client.supports('inlayHint/resolve')) return hint;
      const r = await guard(client.request<InlayHint>('inlayHint/resolve', o, coreToken(token)), null, 'inlayHint/resolve');
      if (r?.tooltip) hint.tooltip = toSingleMarkdown(r.tooltip as never);
      return hint;
    },
  });
  return combine({ dispose: off }, provider);
};
