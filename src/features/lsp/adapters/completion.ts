import { runLspCommand } from './commands';
import type * as M from 'monaco-editor';
import { coreToken, fromLspRange, fromLspRangeIn, guard, textDocument, toLspPos, toSingleMarkdown } from './convert';
import { completionKind } from './kinds';
import { combine, type Adapter } from './context';
import type { CompletionItem, CompletionList, Command, TextEdit } from '../types';
import { anchorProvisional, applyProvisional, applyResolved, buildCtx, finishAfterAccept, type ItemState } from '@/features/editor/intelligence/acceptance';
import { bareName, classifyKind, labelIsGeneric, commitCharsFor } from '@/features/editor/intelligence/completionPlan';
import { COMPLEX_EDIT_COMMAND, parseComplexEdit } from '@/features/editor/intelligence/complexEdit';
import { intel } from '@/features/editor/intelligence/settings';
import { trackCompletionClosers } from '@/features/editor/intelligence/attach';

interface ItemDefaults {
  commitCharacters?: string[];
  editRange?: { start?: unknown; insert?: unknown; replace?: unknown } & Record<string, unknown>;
  insertTextFormat?: number;
  insertTextMode?: number;
}
type RangeLike = M.IRange | { insert: M.IRange; replace: M.IRange };
const singleLine = (r: M.IRange): boolean => r.startLineNumber === r.endLineNumber;
const ACCEPT_CMD = 'kk.lsp.completionAccepted';

/**
 * LSP completion → Monaco. Accepting an item is *one* pipeline (Enter, Tab, click and commit characters all end in Monaco's
 * `_insertSuggestion`):
 *  1. the listed text/range (textEdit / insertText / itemDefaults) is mapped 1:1 — a no-op textEdit marks a *deferred* (Roslyn
 *     "complex") edit whose real content only exists after `completionItem/resolve`;
 *  2. resolve results are folded into the Monaco item before acceptance (`applyResolved`), so Monaco's own insertion — a single undo
 *     step — already contains the override body / parentheses / `<>` / `;`;
 *  3. if the user accepts faster than resolve, the `kk.lsp.completionAccepted` command finishes the job on the live document.
 */
export const completionAdapter: Adapter = ({ monaco, client, languages, settings, sync }) => {
  const opts = client.options('textDocument/completion', (c) => c.completionProvider);
  const states = new WeakMap<M.languages.CompletionItem, ItemState>();
  const cmd = monaco.editor.registerCommand('kk.lsp.executeCommand', (_a, c: Command) => void runLspCommand(monaco, client, c));

  const edits = (list?: TextEdit[]): M.languages.TextEdit[] | undefined => list?.map((e) => ({ range: fromLspRange(e.range), text: e.newText }));

  // Deliberately not tied to Monaco's cancellation token: closing the suggest list (i.e. accepting) cancels it, which used
  // to throw away the signature just when the accept path needed it.
  const ensureResolved = (item: M.languages.CompletionItem): Promise<void> => {
    const st = states.get(item);
    if (!st) return Promise.resolve();
    if (!st.resolving) {
      st.resolving = (async () => {
        let r: CompletionItem | null = null;
        if (client.supports('completionItem/resolve')) r = await guard(client.request<CompletionItem>('completionItem/resolve', st.orig), null, 'completionItem/resolve');
        applyResolved(monaco, st, item, r);
      })();
    }
    return st.resolving;
  };

  const editorFor = (model: M.editor.ITextModel): M.editor.ICodeEditor | undefined => {
    const eds = monaco.editor.getEditors().filter((e) => e.getModel() === model);
    return eds.find((e) => e.hasTextFocus()) ?? eds[0];
  };

  /** Moves the caret behind `()` when the server says no signature takes parameters (`new StringWriter()` stays inside). */
  const leaveEmptyParens = async (ed: M.editor.ICodeEditor, model: M.editor.ITextModel): Promise<void> => {
    const at = ed.getPosition();
    if (!at || !client.supports('textDocument/signatureHelp')) return;
    const version = model.getVersionId();
    const help = await guard(client.request<{ signatures: { parameters?: unknown[] }[] } | null>('textDocument/signatureHelp', { textDocument: textDocument(model), position: toLspPos(at) }), null, 'signatureHelp');
    const now = ed.getPosition();
    if (!help?.signatures.length || help.signatures.some((s) => s.parameters?.length) || model.getVersionId() !== version || !now?.equals(at)) return;
    const line = model.getLineContent(at.lineNumber);
    if (line[at.column - 2] !== '(' || line[at.column - 1] !== ')') return;
    ed.setPosition({ lineNumber: at.lineNumber, column: at.column + 1 });
    ed.trigger('kk.completion', 'closeParameterHints', {});
  };

  const accepted = monaco.editor.registerCommand(ACCEPT_CMD, (_a, item: M.languages.CompletionItem) => {
    const st = states.get(item);
    const ed = st && editorFor(st.model);
    if (!st || !ed) return;
    const triggerHints = (): void => {
      if (st.plan?.insideParens && ed.getOption(monaco.editor.EditorOption.parameterHints).enabled) ed.trigger('kk.completion', 'editor.action.triggerParameterHints', {});
    };
    const done = (): void => {
      if (st.plan) trackCompletionClosers(ed, st.plan.suffix);
      // A constructor (or a call whose signature never arrived) may take no arguments after all.
      if (st.plan?.insideParens && (st.cls === 'type' || !st.info?.known)) void leaveEmptyParens(ed, st.model);
      triggerHints();
      if (st.serverCommand) void runLspCommand(monaco, client, st.serverCommand);
    };
    if (st.baked) return done();
    st.acceptedUnresolved = true;
    if (st.provisional) {
      // `()` is already in the document: behave as usual now and refine when the signature arrives.
      st.plan = st.provisional;
      const refine = anchorProvisional(ed, st);
      trackCompletionClosers(ed, st.plan.suffix);
      triggerHints();
      void ensureResolved(item).then(() => {
        const moved = refine?.();
        if (st.plan !== st.provisional && st.plan?.suffix.includes(';')) trackCompletionClosers(ed, st.plan.suffix);
        if (moved) ed.trigger('kk.completion', 'closeParameterHints', {});
        else if (st.plan?.insideParens && (st.cls === 'type' || !st.info?.known)) void leaveEmptyParens(ed, st.model);
        if (st.serverCommand) void runLspCommand(monaco, client, st.serverCommand);
      });
      return;
    }
    const line = st.model.getLineContent(ed.getPosition()?.lineNumber ?? 1);
    void ensureResolved(item).then(() => {
      finishAfterAccept(ed, st, line);
      done();
    });
  });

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
      const cfg = intel();
      const finishing = cfg.autoParens || cfg.autoGenerics || cfg.autoSemicolon;
      const wordStart = { lineNumber: position.lineNumber, column: word.startColumn };
      const afterNew = /\bnew\s+(?:[\p{L}\p{N}_]+\.)*$/u.test(model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1));
      let ctxMemo: ReturnType<typeof buildCtx> | undefined;
      const getCtx = (): ReturnType<typeof buildCtx> => (ctxMemo === undefined ? (ctxMemo = buildCtx(model, wordStart, position)) : ctxMemo);
      const suggestions: M.languages.CompletionItem[] = [];
      for (const it of list.items) {
        const format: number | undefined = it.insertTextFormat ?? d?.insertTextFormat;
        const isSnippet = format === 2;
        if (isSnippet && !allowSnippets) continue;
        let range: RangeLike = fallback;
        const cls = classifyKind(it.kind);
        let text = it.insertText ?? '';
        let fromLabel = !it.insertText;
        const te = it.textEdit as ({ newText: string; range?: unknown; insert?: unknown; replace?: unknown }) | undefined;
        if (te) {
          text = te.newText;
          fromLabel = false;
          if (te.insert && te.replace) range = { insert: fromLspRangeIn(model, te.insert as never), replace: fromLspRangeIn(model, te.replace as never) };
          else if (te.range) range = fromLspRangeIn(model, te.range as never);
        } else if (d?.editRange) {
          const er = d.editRange;
          if (er.insert && er.replace) range = { insert: fromLspRangeIn(model, er.insert as never), replace: fromLspRangeIn(model, er.replace as never) };
          else if (er.start) range = fromLspRangeIn(model, er as never);
          const ted = (it as { textEditText?: string }).textEditText;
          if (ted !== undefined) { text = ted; fromLabel = false; }
        }
        // Items listed without any text (label only): Roslyn labels carry display suffixes (`List<>`, `Foo(int x)`) that must not be inserted.
        if (fromLabel) text = cls === 'other' ? it.label : bareName(it.label);
        const check = 'insert' in range ? range.replace : range;
        if (!singleLine(check) || ('insert' in range && !singleLine(range.insert))) range = fallback;
        const listedRange = 'insert' in range ? range.replace : range;
        const filterBase = bareName(it.filterText ?? it.label).toLowerCase();
        const deferred = !isSnippet && ((!!te || !!d?.editRange) && text === model.getValueInRange(listedRange) && text.toLowerCase() !== filterBase || !!parseComplexEdit(it.command));
        const label = it.labelDetails ? { label: it.label, detail: it.labelDetails.detail, description: it.labelDetails.description } : it.label;
        const attach = deferred || (cls !== 'other' && !isSnippet && finishing);
        const cc = it.commitCharacters ?? d?.commitCharacters ?? opts?.allCommitCharacters;
        const item: M.languages.CompletionItem = {
          label,
          kind: completionKind(monaco, it.kind),
          detail: it.detail,
          documentation: toSingleMarkdown(it.documentation as never),
          sortText: it.sortText,
          filterText: it.filterText,
          preselect: it.preselect,
          commitCharacters: commitCharsFor(cc, attach && (cls === 'callable' ? cfg.autoParens : cls === 'type' && (labelIsGeneric(it.label) || afterNew))),
          tags: it.tags?.includes(1) || it.deprecated ? [monaco.languages.CompletionItemTag.Deprecated] : undefined,
          insertText: text,
          range,
          insertTextRules:
            (isSnippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : 0) |
            ((it.insertTextMode ?? d?.insertTextMode) === 1 ? monaco.languages.CompletionItemInsertTextRule.KeepWhitespace : 0),
          additionalTextEdits: edits(it.additionalTextEdits),
          command: attach
            ? { id: ACCEPT_CMD, title: 'Finish completion', arguments: [undefined] }
            : it.command && it.command.command !== COMPLEX_EDIT_COMMAND ? { id: 'kk.lsp.executeCommand', title: it.command.title, arguments: [it.command] } : undefined,
        };
        if (attach) {
          (item.command as { arguments: unknown[] }).arguments = [item];
          states.set(item, {
            orig: it, model, cls: isSnippet ? 'other' : cls, name: text, genericHint: labelIsGeneric(it.label), deferred, snippetItem: isSnippet,
            wordStart, getCtx, acceptedUnresolved: false, baked: false, plan: null, provisional: null, complex: null, info: null, typeParams: [],
            serverCommand: it.command && it.command.command !== COMPLEX_EDIT_COMMAND ? it.command : undefined,
          });
          applyProvisional(monaco, states.get(item)!, item);
        }
        suggestions.push(item);
      }
      return { suggestions, incomplete: list.isIncomplete };
    },
    async resolveCompletionItem(item) {
      if (states.has(item)) {
        await ensureResolved(item);
        return item;
      }
      return item; // items without finishing logic: documentation only comes from the list
    },
  };
  return combine(cmd, accepted, monaco.languages.registerCompletionItemProvider([...languages], provider));
};
