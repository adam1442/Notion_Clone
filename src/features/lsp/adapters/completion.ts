import { runLspCommand } from './commands';
import type * as M from 'monaco-editor';
import { coreToken, fromLspRange, fromLspRangeIn, guard, textDocument, toLspPos, toSingleMarkdown } from './convert';
import { completionKind } from './kinds';
import { combine, type Adapter } from './context';
import type { CompletionItem, CompletionList, Command, TextEdit } from '../types';

interface ItemDefaults {
  commitCharacters?: string[];
  editRange?: { start?: unknown; insert?: unknown; replace?: unknown } & Record<string, unknown>;
  insertTextFormat?: number;
  insertTextMode?: number;
}
type RangeLike = M.IRange | { insert: M.IRange; replace: M.IRange };
const singleLine = (r: M.IRange): boolean => r.startLineNumber === r.endLineNumber;

export const completionAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const opts = client.options('textDocument/completion', (c) => c.completionProvider);
  const originals = new WeakMap<M.languages.CompletionItem, CompletionItem>();
  const cmd = monaco.editor.registerCommand('kk.lsp.executeCommand', (_a, c: Command) => void runLspCommand(monaco, client, c));

  const edits = (list?: TextEdit[]): M.languages.TextEdit[] | undefined => list?.map((e) => ({ range: fromLspRange(e.range), text: e.newText }));

  const provider: M.languages.CompletionItemProvider = {
    triggerCharacters: opts?.triggerCharacters ?? ['.'],
    async provideCompletionItems(model, position, context, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
      const word = model.getWordUntilPosition(position);
      const fallback: M.IRange = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
      const res = await guard(
        client.request<CompletionList | CompletionItem[] | null>(
          'textDocument/completion',
          { textDocument: textDocument(model), position: toLspPos(position), context: { triggerKind: context.triggerKind + 1, triggerCharacter: context.triggerCharacter } },
          coreToken(token),
        ),
        null,
        'completion',
      );
      if (!res) return { suggestions: [] };
      const list: CompletionList & { itemDefaults?: ItemDefaults } = Array.isArray(res) ? { items: res, isIncomplete: false } : res;
      const d = list.itemDefaults;
      const allowSnippets = settings().completionSnippets;
      const suggestions: M.languages.CompletionItem[] = [];
      for (const it of list.items) {
        const format = it.insertTextFormat ?? d?.insertTextFormat;
        if (format === 2 && !allowSnippets) continue;
        let range: RangeLike = fallback;
        let text = it.insertText ?? it.label;
        const te = it.textEdit as ({ newText: string; range?: unknown; insert?: unknown; replace?: unknown }) | undefined;
        if (te) {
          text = te.newText;
          if (te.insert && te.replace) range = { insert: fromLspRangeIn(model, te.insert as never), replace: fromLspRangeIn(model, te.replace as never) };
          else if (te.range) range = fromLspRangeIn(model, te.range as never);
        } else if (d?.editRange) {
          const er = d.editRange;
          if (er.insert && er.replace) range = { insert: fromLspRangeIn(model, er.insert as never), replace: fromLspRangeIn(model, er.replace as never) };
          else if (er.start) range = fromLspRangeIn(model, er as never);
          text = (it as { textEditText?: string }).textEditText ?? text;
        }
        const check = 'insert' in range ? range.replace : range;
        if (!singleLine(check) || ('insert' in range && !singleLine(range.insert))) range = fallback;
        const label = it.labelDetails ? { label: it.label, detail: it.labelDetails.detail, description: it.labelDetails.description } : it.label;
        const item: M.languages.CompletionItem = {
          label,
          kind: completionKind(monaco, it.kind),
          detail: it.detail,
          documentation: toSingleMarkdown(it.documentation as never),
          sortText: it.sortText,
          filterText: it.filterText,
          preselect: it.preselect,
          commitCharacters: it.commitCharacters ?? d?.commitCharacters ?? opts?.allCommitCharacters,
          tags: it.tags?.includes(1) || it.deprecated ? [monaco.languages.CompletionItemTag.Deprecated] : undefined,
          insertText: text,
          range,
          insertTextRules:
            (format === 2 ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : 0) |
            ((it.insertTextMode ?? d?.insertTextMode) === 1 ? monaco.languages.CompletionItemInsertTextRule.KeepWhitespace : 0),
          additionalTextEdits: edits(it.additionalTextEdits),
          command: it.command ? { id: 'kk.lsp.executeCommand', title: it.command.title, arguments: [it.command] } : undefined,
        };
        originals.set(item, it);
        suggestions.push(item);
      }
      return { suggestions, incomplete: list.isIncomplete };
    },
    async resolveCompletionItem(item, token) {
      const orig = originals.get(item);
      if (!orig || !client.supports('completionItem/resolve')) return item;
      const r = await guard(client.request<CompletionItem>('completionItem/resolve', orig, coreToken(token)), null, 'completionItem/resolve');
      if (!r) return item;
      if (r.documentation) item.documentation = toSingleMarkdown(r.documentation as never);
      if (r.detail) item.detail = r.detail;
      if (r.additionalTextEdits) item.additionalTextEdits = edits(r.additionalTextEdits);
      if (r.command) item.command = { id: 'kk.lsp.executeCommand', title: r.command.title, arguments: [r.command] };
      return item;
    },
  };
  return combine(cmd, monaco.languages.registerCompletionItemProvider([...languages], provider));
};
