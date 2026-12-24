import { registerAction } from '@/actions/registry';
import { docEvents, listDocs } from '@/features/editor/service/documents';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { setProvider } from '@/features/lsp/featureTelemetry';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { setSetting } from '@/features/settings/api';
import { startCodeLensAppearance } from './appearance';
import { registerBuiltinLensCommands } from './builtinCommands';
import { gitContributor } from './gitContributor';
import { implementationsContributor, lspLensContributor } from './lspContributors';
import { clearCodeLensCache, registerCodeLensProvider } from './provider';
import { codeLensRegistry } from './registry';
import { CODELENS_DEFS, getCodeLensSettings } from './settings';
import { wpfBindingsContributor, wpfCodeBehindContributor, wpfHandlersContributor } from './wpfContributors';

/**
 * CodeLens (agent 18). Nothing heavy at import time: the Monaco provider is registered when the first C# document opens,
 * contributors are only *called* while their `codelens.*` toggle is on.
 */
registerSettings(CODELENS_DEFS);
registerSettingsPage({ path: ['Editor', 'CodeLens'], title: 'CodeLens', keywords: ['references', 'implementations', 'lens', 'tests', 'git blame', 'wpf'], load: () => import('./CodeLensPage') });
startCodeLensAppearance();
registerBuiltinLensCommands();

for (const c of [lspLensContributor, implementationsContributor, gitContributor, wpfCodeBehindContributor, wpfHandlersContributor, wpfBindingsContributor]) codeLensRegistry.register(c);

registerAction({
  id: 'editor.toggleCodeLens', title: 'Toggle CodeLens', category: 'View', icon: undefined,
  keys: { rider: ['Ctrl+Alt+Shift+Y'], vs: ['Ctrl+Alt+Shift+Y'], vscode: ['Ctrl+Alt+Shift+Y'] },
  aliases: ['code lens', 'references lens'],
  menu: { path: ['View'], order: 92, group: 'editor-hints' },
  checked: () => getCodeLensSettings().enabled,
  run: () => void setSetting('codelens.enabled', !getCodeLensSettings().enabled),
});
registerAction({ id: 'codelens.clearCache', title: 'Clear CodeLens Cache', category: 'Language Server', run: () => void clearCodeLensCache() });
registerAction({ id: 'codelens.refresh', title: 'Refresh CodeLens', category: 'Language Server', run: () => codeLensRegistry.refresh() });

let reg: { dispose(): void } | null = null;
let starting = false;
async function ensureProvider(): Promise<void> {
  if (reg || starting) return;
  starting = true;
  const monaco = await loadMonaco();
  reg = registerCodeLensProvider(monaco, ['csharp']);
  recordProvider();
}
/** The diagnostics report's provider record. Server teardown clears all records, so it is written again on start/stop. */
function recordProvider(): void {
  if (reg) setProvider('codeLens', { registered: true, languages: ['csharp'] });
}
docEvents.opened.event((d) => { if (d.model.getLanguageId() === 'csharp') void ensureProvider(); });
if (listDocs().some((d) => d.model.getLanguageId() === 'csharp')) void ensureProvider();

// Server events: refresh when it (re)starts, stops, or asks (workspace/codeLens/refresh, ready signal).
const hook = (client: NonNullable<typeof LanguageServerManager.client>): void => void client.onRefresh.event((k) => { if (k === 'codeLens') codeLensRegistry.refresh(); });
LanguageServerManager.onDidStart.event(hook);
LanguageServerManager.onDidStart.event(recordProvider);
LanguageServerManager.onDidStop.event(() => {
  recordProvider();
  codeLensRegistry.refresh();
});
if (LanguageServerManager.client) hook(LanguageServerManager.client);
