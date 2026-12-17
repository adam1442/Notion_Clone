import type * as M from 'monaco-editor';
import { coreToken, fromLspRange, guard, textDocument, toLspPos, toLspRange } from './convert';
import { combine, type Adapter } from './context';
import type { TextEdit } from '../types';

const fmtOptions = (o: M.languages.FormattingOptions): Record<string, unknown> => ({ tabSize: o.tabSize, insertSpaces: o.insertSpaces, trimTrailingWhitespace: true, insertFinalNewline: false });
const convert = (edits: TextEdit[] | null): M.languages.TextEdit[] | undefined => edits?.map((e) => ({ range: fromLspRange(e.range), text: e.newText }));

export const formattingAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const langs = [...languages];
  const l = monaco.languages;
  const ds: M.IDisposable[] = [];
  if (client.supports('textDocument/formatting'))
    ds.push(
      l.registerDocumentFormattingEditProvider(langs, {
        displayName: 'Language server',
        async provideDocumentFormattingEdits(model, options, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          return convert(await guard(client.request<TextEdit[] | null>('textDocument/formatting', { textDocument: textDocument(model), options: fmtOptions(options) }, coreToken(token)), null, 'formatting'));
        },
      }),
    );
  if (client.supports('textDocument/rangeFormatting'))
    ds.push(
      l.registerDocumentRangeFormattingEditProvider(langs, {
        displayName: 'Language server',
        async provideDocumentRangeFormattingEdits(model, range, options, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          return convert(await guard(client.request<TextEdit[] | null>('textDocument/rangeFormatting', { textDocument: textDocument(model), range: toLspRange(range), options: fmtOptions(options) }, coreToken(token)), null, 'rangeFormatting'));
        },
      }),
    );
  const ot = client.options('textDocument/onTypeFormatting', (c) => c.documentOnTypeFormattingProvider);
  if (ot)
    ds.push(
      l.registerOnTypeFormattingEditProvider(langs, {
        autoFormatTriggerCharacters: [ot.firstTriggerCharacter, ...(ot.moreTriggerCharacter ?? [])],
        async provideOnTypeFormattingEdits(model, position, ch, options, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
          if (!settings().formatOnType) return undefined;
          return convert(await guard(client.request<TextEdit[] | null>('textDocument/onTypeFormatting', { textDocument: textDocument(model), position: toLspPos(position), ch, options: fmtOptions(options) }, coreToken(token)), null, 'onTypeFormatting'));
        },
      }),
    );
  return combine(...ds);
};
