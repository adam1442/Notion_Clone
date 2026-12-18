import type * as M from 'monaco-editor';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { runLspCommand } from '@/features/lsp/adapters/commands';
import type { Command } from '@/features/lsp/types';
import type { LensCommand } from './registry';

/** Client-side lens command table. Extension point: Test Explorer registers `dotnet.test.run` / `dotnet.test.debug` here. */
export type LensCommandHandler = (args: unknown[]) => void | Promise<void>;
const handlers = new Map<string, LensCommandHandler>();

export function registerCodeLensCommand(id: string, h: LensCommandHandler): M.IDisposable {
  handlers.set(id, h);
  return { dispose: () => { if (handlers.get(id) === h) handlers.delete(id); } };
}
export const hasCodeLensCommand = (id: string): boolean => handlers.has(id);

/** Server commands that show references: executed by the client as Find Usages (peek) — see adapters/commands.ts. */
const REFERENCE_COMMANDS = new Set(['roslyn.client.peekReferences', 'editor.action.showReferences', 'editor.action.peekLocations', 'dotnet.showReferences']);
export const isReferenceCommand = (id: string): boolean => REFERENCE_COMMANDS.has(id);
/** Test lenses are only shown when somebody can run them. */
export const isTestCommand = (id: string): boolean => /^dotnet\.test\.|^roslyn\.client\.(run|debug)Test/i.test(id) || /\btest\b/i.test(id);

export async function execLensCommand(monaco: typeof M, c: { commandId: string; args?: unknown[] }): Promise<void> {
  const h = handlers.get(c.commandId);
  if (h) return void (await h(c.args ?? []));
  const client = LanguageServerManager.client;
  if (!client) return;
  const cmd: Command = { title: '', command: c.commandId, arguments: c.args };
  await runLspCommand(monaco, client, cmd);
}

export const toMonacoCommand = (c: LensCommand): M.languages.Command => ({
  id: 'kk.codelens.exec',
  title: c.title,
  tooltip: c.tooltip,
  arguments: [{ commandId: c.id, args: c.args }],
});
