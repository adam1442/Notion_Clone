import type * as M from 'monaco-editor';
import type { LspClient } from '../LspClient';
import type { Command } from '../types';

/** Commands servers expect the *client* to execute ("N references" code lenses). Roslyn: `roslyn.client.peekReferences`. */
const SHOW_REFERENCES = new Set(['editor.action.showReferences', 'editor.action.peekLocations', 'roslyn.client.peekReferences', 'dotnet.showReferences']);

export const isClientSideCommand = (c: Command): boolean => SHOW_REFERENCES.has(c.command);

/**
 * Runs a server-provided command. Reference lenses are executed here as Find Usages at the lens position (the server's
 * pre-computed location list is ignored — Monaco's own references widget re-queries `textDocument/references`).
 */
export async function runLspCommand(monaco: typeof M, client: LspClient, c: Command): Promise<void> {
  if (isClientSideCommand(c)) {
    const [uri, pos] = (c.arguments ?? []) as [string | { external?: string; path?: string } | undefined, { line: number; character: number } | undefined];
    const wanted = typeof uri === 'string' ? uri : (uri?.external ?? '');
    const editor = monaco.editor.getEditors().find((e) => e.getModel()?.uri.toString() === monaco.Uri.parse(wanted).toString()) ?? monaco.editor.getEditors().find((e) => e.hasTextFocus());
    if (!editor || !pos) return;
    editor.setPosition({ lineNumber: pos.line + 1, column: pos.character + 1 });
    editor.focus();
    await editor.getAction('editor.action.goToReferences')?.run();
    return;
  }
  await client.request('workspace/executeCommand', { command: c.command, arguments: c.arguments }).catch(() => undefined);
}
