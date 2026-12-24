import type { TextEdit } from 'vscode-languageserver-types';
import { delay } from '@/core/async';
import { getDoc } from '@/features/editor/service/documents';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { LspService } from '@/features/lsp/service';
import { toFileUri } from '@/platform/path';

const timeout = <T,>(p: Promise<T>, ms: number): Promise<T | 'timeout'> => Promise.race([p, delay(ms).then(() => 'timeout' as const)]);

export type LspFormatResult = 'applied' | 'unchanged' | 'unavailable' | 'timeout';

/** True when the language server is up and can format. */
export const lspFormatReady = (): boolean => !!LanguageServerManager.client?.supports('textDocument/formatting');

/** `textDocument/formatting` for an open document; the edits are applied as one undoable model edit. */
export async function lspFormatDoc(path: string, timeoutMs = 3000): Promise<LspFormatResult> {
  const doc = getDoc(path);
  const c = LanguageServerManager.client;
  // While the project loads, requests are held: report unavailable instead of delaying the save.
  if (!doc || !c || !c.documentsReady || !c.supports('textDocument/formatting')) return 'unavailable';
  await delay(120); // let the incremental didChange of the last edit reach the server
  const o = doc.model.getOptions();
  const res = await timeout(c.request<TextEdit[] | null>('textDocument/formatting', { textDocument: { uri: toFileUri(path) }, options: { tabSize: o.tabSize, insertSpaces: o.insertSpaces } }), timeoutMs).catch(() => 'timeout' as const);
  if (res === 'timeout') return 'timeout';
  if (!res || res.length === 0) return 'unchanged';
  doc.model.pushStackElement();
  doc.model.pushEditOperations([], res.map((e) => ({ range: { startLineNumber: e.range.start.line + 1, startColumn: e.range.start.character + 1, endLineNumber: e.range.end.line + 1, endColumn: e.range.end.character + 1 }, text: e.newText })), () => null);
  doc.model.pushStackElement();
  return 'applied';
}

export async function lspOrganizeUsings(path: string, timeoutMs = 3000): Promise<boolean> {
  // A request held for the project load would outlive the timeout and edit the file later.
  if (!LanguageServerManager.client?.documentsReady) return false;
  const r = await timeout(LspService.organizeImports(path).catch(() => false), timeoutMs);
  return r === true;
}
