import type * as M from 'monaco-editor';
import { coreToken, fromLspRangeIn, guard, textDocument, toLspPos, toMarkdown, toSingleMarkdown } from './convert';
import type { Adapter } from './context';
import type { Hover, SignatureHelp } from '../types';

export const hoverAdapter: Adapter = ({ monaco, client, languages, sync }) =>
  monaco.languages.registerHoverProvider([...languages], {
    async provideHover(model, position, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
      const h = await guard(client.request<Hover | null>('textDocument/hover', { textDocument: textDocument(model), position: toLspPos(position) }, coreToken(token)), null, 'hover');
      if (!h) return null;
      const contents = toMarkdown(h.contents as never);
      if (!contents.length) return null;
      return { contents, range: h.range ? fromLspRangeIn(model, h.range) : undefined };
    },
  });

export const signatureAdapter: Adapter = ({ monaco, client, languages, sync }) => {
  const opts = client.options('textDocument/signatureHelp', (c) => c.signatureHelpProvider);
  return monaco.languages.registerSignatureHelpProvider([...languages], {
    signatureHelpTriggerCharacters: opts?.triggerCharacters ?? ['(', ','],
    signatureHelpRetriggerCharacters: opts?.retriggerCharacters ?? [')'],
    async provideSignatureHelp(model, position, token, context) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
      const h = await guard(
        client.request<SignatureHelp | null>(
          'textDocument/signatureHelp',
          { textDocument: textDocument(model), position: toLspPos(position), context: { triggerKind: context.triggerKind, triggerCharacter: context.triggerCharacter, isRetrigger: context.isRetrigger } },
          coreToken(token),
        ),
        null,
        'signatureHelp',
      );
      if (!h || !h.signatures.length) return null;
      const value: M.languages.SignatureHelp = {
        activeSignature: h.activeSignature ?? 0,
        activeParameter: h.activeParameter ?? h.signatures[h.activeSignature ?? 0]?.activeParameter ?? 0,
        signatures: h.signatures.map((s) => ({
          label: s.label,
          documentation: toSingleMarkdown(s.documentation as never),
          activeParameter: s.activeParameter ?? undefined,
          parameters: (s.parameters ?? []).map((p) => ({ label: p.label as string | [number, number], documentation: toSingleMarkdown(p.documentation as never) })),
        })),
      };
      return { value, dispose() {} };
    },
  });
};
