import type * as M from 'monaco-editor';
import { applyWorkspaceEdit } from '../applyWorkspaceEdit';
import { coreToken, fromLspRangeIn, guard, textDocument, toLspPos } from './convert';
import type { Adapter } from './context';
import type { Range, WorkspaceEdit } from '../types';

type Prepare = Range | { range: Range; placeholder?: string } | { defaultBehavior: boolean } | null;

/**
 * Monaco's standalone bulk-edit service only supports text edits in already-open models, so the edit is applied by our
 * own WorkspaceEdit applier (multi-file, resource operations, undo toast) inside `provideRenameEdits`; Monaco gets an empty edit.
 */
export const renameAdapter: Adapter = ({ monaco, client, languages }) =>
  monaco.languages.registerRenameProvider([...languages], {
    async resolveRenameLocation(model, position, token): Promise<M.languages.RenameLocation & M.languages.Rejection> {
      const word = model.getWordAtPosition(position);
      const wordRange: M.IRange | null = word ? { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn } : null;
      const reject = { range: { startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: position.lineNumber, endColumn: position.column }, text: '', rejectReason: 'You cannot rename this element.' };
      if (client.supports('textDocument/prepareRename')) {
        const res = await guard(client.request<Prepare>('textDocument/prepareRename', { textDocument: textDocument(model), position: toLspPos(position) }, coreToken(token)), undefined, 'prepareRename');
        if (res === undefined) return wordRange ? { range: wordRange, text: model.getValueInRange(wordRange) } : reject;
        if (res === null) return reject;
        if ('defaultBehavior' in res) return wordRange ? { range: wordRange, text: model.getValueInRange(wordRange) } : reject;
        const range = fromLspRangeIn(model, 'range' in res ? res.range : res);
        return { range, text: 'placeholder' in res && res.placeholder ? res.placeholder : model.getValueInRange(range) };
      }
      return wordRange ? { range: wordRange, text: model.getValueInRange(wordRange) } : reject;
    },
    async provideRenameEdits(model, position, newName, token): Promise<M.languages.WorkspaceEdit & M.languages.Rejection> {
      const edit = await guard(client.request<WorkspaceEdit | null>('textDocument/rename', { textDocument: textDocument(model), position: toLspPos(position), newName }, coreToken(token)), null, 'rename');
      if (!edit) return { edits: [], rejectReason: 'The language server could not rename this symbol.' };
      if (token.isCancellationRequested) return { edits: [] };
      const res = await applyWorkspaceEdit(edit, { label: `Rename to ${newName}`, verb: 'Renamed', toast: true });
      return res.applied ? { edits: [] } : { edits: [], rejectReason: res.failureReason ?? 'Rename failed' };
    },
  });
