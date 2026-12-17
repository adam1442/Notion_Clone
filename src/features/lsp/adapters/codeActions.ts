import type * as M from 'monaco-editor';
import { applyWorkspaceEdit } from '../applyWorkspaceEdit';
import { getDiagnostics } from '../stores/diagnosticsStore';
import type { LspClient } from '../LspClient';
import type { CodeAction, Command, Diagnostic, Range } from '../types';
import { coreToken, guard, textDocument, toLspRange, wireUri } from './convert';
import { combine, type Adapter } from './context';
import type { CancellationToken } from '@/core/async';

export type LspAction = CodeAction | Command;
const isCommand = (a: LspAction): a is Command => typeof (a as Command).command === 'string';
const titleOf = (a: LspAction): string => a.title;

const overlaps = (a: Range, b: Range): boolean =>
  !(a.end.line < b.start.line || (a.end.line === b.start.line && a.end.character < b.start.character) || b.end.line < a.start.line || (b.end.line === a.start.line && b.end.character < a.start.character));

/** Shared by the Monaco provider and `LspService.codeActionsAt`. */
export async function requestCodeActions(client: LspClient, uri: string, range: Range, only?: string[], token?: CancellationToken, trigger = 1): Promise<LspAction[]> {
  const diagnostics: Diagnostic[] = getDiagnostics(uri).filter((d) => overlaps(d.range, range));
  const res = await guard(client.request<LspAction[] | null>('textDocument/codeAction', { textDocument: { uri }, range, context: { diagnostics, only, triggerKind: trigger } }, token), null, 'codeAction');
  return res ?? [];
}

/** Resolves lazily (edit/command), applies the edit and runs the server command. */
export async function runCodeAction(client: LspClient, action: LspAction): Promise<void> {
  if (isCommand(action)) {
    await client.request('workspace/executeCommand', { command: action.command, arguments: action.arguments }).catch(() => undefined);
    return;
  }
  let a: CodeAction = action;
  if (!a.edit && client.supports('codeAction/resolve')) a = (await guard(client.request<CodeAction>('codeAction/resolve', a), a, 'codeAction/resolve')) ?? a;
  if (a.edit) {
    const r = await applyWorkspaceEdit(a.edit, { label: a.title, verb: a.title });
    if (!r.applied) return;
  }
  if (a.command) await client.request('workspace/executeCommand', { command: a.command.command, arguments: a.command.arguments }).catch(() => undefined);
}

export const codeActionAdapter: Adapter = ({ monaco, client, languages, sync }) => {
  const cmd = monaco.editor.registerCommand('kk.lsp.applyCodeAction', (_a, action: LspAction) => runCodeAction(client, action));
  const kinds = client.options('textDocument/codeAction', (c) => (typeof c.codeActionProvider === 'object' ? c.codeActionProvider : undefined))?.codeActionKinds;
  const provider = monaco.languages.registerCodeActionProvider(
    [...languages],
    {
      async provideCodeActions(model, range, context, token) {
      if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
        const only = context.only ? [context.only] : undefined;
        const list = await requestCodeActions(client, wireUri(model), toLspRange(range), only, coreToken(token), context.trigger === 2 ? 2 : 1);
        const actions: M.languages.CodeAction[] = list.map((a) => ({
          title: titleOf(a),
          kind: isCommand(a) ? undefined : a.kind,
          isPreferred: isCommand(a) ? undefined : a.isPreferred,
          disabled: isCommand(a) ? undefined : a.disabled?.reason,
          command: { id: 'kk.lsp.applyCodeAction', title: titleOf(a), arguments: [a] },
        }));
        return { actions, dispose() {} };
      },
    },
    { providedCodeActionKinds: kinds ?? ['quickfix', 'refactor', 'source'] },
  );
  void textDocument;
  return combine(cmd, provider);
};
