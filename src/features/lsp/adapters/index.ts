import type * as M from 'monaco-editor';
import type { DocumentSync } from '../DocumentSync';
import type { LspClient } from '../LspClient';
import type { LspSettings } from '../settings';
import { codeActionAdapter } from './codeActions';
import { completionAdapter } from './completion';
import { combine, type Adapter, type AdapterContext } from './context';
import { formattingAdapter } from './formatting';
import { hoverAdapter, signatureAdapter } from './hover';
import { inlayHintsAdapter } from './inlayHints';
import { diagnosticsAdapter } from './markers';
import { navigationAdapter } from './navigation';
import { renameAdapter } from './rename';
import { semanticTokensAdapter } from './semanticTokens';
import { structureAdapter } from './symbols';
import { createLogger } from '@/core/log';

const log = createLogger('lsp.adapters');

/** Registers every provider the server supports. Each adapter guards itself on `client.supports(...)`. */
export function registerAdapters(monaco: typeof M, client: LspClient, sync: DocumentSync, languages: readonly string[], settings: () => LspSettings): M.IDisposable {
  const ctx: AdapterContext = { monaco, client, sync, languages, settings };
  const table: [string, string | null, Adapter][] = [
    ['diagnostics', null, diagnosticsAdapter],
    ['completion', 'textDocument/completion', completionAdapter],
    ['hover', 'textDocument/hover', hoverAdapter],
    ['signatureHelp', 'textDocument/signatureHelp', signatureAdapter],
    ['navigation', null, navigationAdapter],
    ['structure', null, structureAdapter],
    ['rename', 'textDocument/rename', renameAdapter],
    ['codeAction', 'textDocument/codeAction', codeActionAdapter],
    ['formatting', null, formattingAdapter],
    ['semanticTokens', 'textDocument/semanticTokens/full', semanticTokensAdapter],
    ['inlayHints', 'textDocument/inlayHint', inlayHintsAdapter],
  ];
  const ds: M.IDisposable[] = [];
  for (const [name, method, adapter] of table) {
    if (method && !client.supports(method)) {
      log.debug(`skip ${name}: server lacks ${method}`);
      continue;
    }
    try {
      ds.push(adapter(ctx));
    } catch (e) {
      log.error(`adapter ${name} failed to register`, e);
    }
  }
  return combine(...ds);
}
