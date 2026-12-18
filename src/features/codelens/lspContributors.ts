import type * as M from 'monaco-editor';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { coreToken, fromLspRange, guard, textDocument, toLspPos } from '@/features/lsp/adapters/convert';
import type { CodeLens, Command, Location, LocationLink } from '@/features/lsp/types';
import { symbolsOf } from './classify';
import { hasCodeLensCommand, isReferenceCommand, isTestCommand } from './commands';
import type { CodeLensContributor, Lens, LensCommand } from './registry';
import { getCodeLensSettings } from './settings';

const LANGS = ['csharp'] as const;
const readyClient = () => {
  const c = LanguageServerManager.client;
  return c && c.isReady ? c : null;
};
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** textDocument/codeLens + codeLens/resolve: reference counts and test lenses computed by the server. */
export const lspLensContributor: CodeLensContributor = {
  id: 'lsp',
  title: 'Language server (references, tests)',
  settingKey: 'references',
  enabledWhen: (s) => s.references || s.tests,
  languages: LANGS,
  async provide(model, token) {
    const client = readyClient();
    if (!client || !client.supports('textDocument/codeLens')) return [];
    const res = await guard(client.request<CodeLens[] | null>('textDocument/codeLens', { textDocument: textDocument(model) }, coreToken(token)), null, 'codeLens');
    return (res ?? [])
      .map((c): Lens => ({ range: fromLspRange(c.range), data: c, command: c.command ? toLensCommand(c.command) : undefined }))
      .filter((l) => !l.command || accept(l.command));
  },
  async resolve(_model, lens, token) {
    const orig = lens.data as CodeLens | undefined;
    const client = readyClient();
    let command = lens.command;
    if (!command) {
      if (!orig || !client?.options('textDocument/codeLens', (c) => c.codeLensProvider)?.resolveProvider) return { ...lens, hidden: true };
      const r = await guard(client.request<CodeLens>('codeLens/resolve', orig, coreToken(token)), null, 'codeLens/resolve');
      command = r?.command ? toLensCommand(r.command) : undefined;
    }
    if (!command) return { ...lens, hidden: true };
    if (!accept(command)) return { ...lens, hidden: true };
    return { ...lens, command, zero: /^0\s/.test(command.title) };
  },
};

const toLensCommand = (c: Command): LensCommand => ({ id: c.command, title: c.title, args: c.arguments });

/** Test lenses need a Test Explorer handler (otherwise hidden); toggles for references/tests are honoured here too. */
function accept(command: LensCommand): boolean {
  const s = getCodeLensSettings();
  if (isTestCommand(command.id)) return s.tests && hasCodeLensCommand(command.id);
  if (isReferenceCommand(command.id)) return s.references;
  return true;
}

type Impl = Location[] | LocationLink[] | Location | null;

/** Implementations: interfaces, abstract classes/members — counted with textDocument/implementation when the lens is resolved. */
export const implementationsContributor: CodeLensContributor = {
  id: 'implementations',
  title: 'Implementations',
  settingKey: 'implementations',
  languages: LANGS,
  provide(model) {
    if (!readyClient()) return [];
    const out: Lens[] = [];
    for (const sym of symbolsOf(model).values()) {
      if (!sym.implementable || sym.cat === 'field' || sym.cat === 'enum') continue;
      out.push({ range: { startLineNumber: sym.line, startColumn: sym.column, endLineNumber: sym.line, endColumn: sym.column + sym.name.length }, data: { line: sym.line, column: sym.column } });
    }
    return out;
  },
  async resolve(model, lens, token: M.CancellationToken) {
    const client = readyClient();
    const d = lens.data as { line: number; column: number } | undefined;
    if (!client || !d || !client.supports('textDocument/implementation')) return { ...lens, hidden: true };
    const pos = toLspPos({ lineNumber: d.line, column: d.column });
    const res = await guard(client.request<Impl>('textDocument/implementation', { textDocument: textDocument(model), position: pos }, coreToken(token)), null, 'implementation');
    const n = res === null ? 0 : Array.isArray(res) ? res.length : 1;
    return { ...lens, zero: n === 0, command: { id: 'kk.codelens.goToImplementations', title: plural(n, 'implementation', 'implementations'), args: [model.uri.toString(), d.line, d.column] } };
  },
};
