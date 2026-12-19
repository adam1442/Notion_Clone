import { registerAction } from '@/actions/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { docEvents, listDocs } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { undoLastWorkspaceEdit } from './applyWorkspaceEdit';
import { LanguageServerManager } from './LanguageServerManager';
import { installRestoreAssist } from './restoreAssist';
import { installOrUpdateServer, selectRoslynFolder } from './provisioning';
import { getLspSettings } from './settings';
import { createSymbolSource, LspService } from './service';
import { lspLogStore } from './stores/logStore';
import { LspStatusWidget } from './ui/LspStatusWidget';

/**
 * Language intelligence (agent 3). Nothing heavy loads here: the server (and its adapters/worker) starts lazily when
 * the first C#/Razor model is created, or on workspace open when `lsp.startMode` says so.
 */
const LANGS = new Set(['csharp', 'razor']);

statusBarWidgets.register({ id: 'lsp', title: 'Language Server', align: 'right', priority: 5, component: LspStatusWidget });
installRestoreAssist();

registerAction({ id: 'lsp.restart', title: 'Restart Language Server', category: 'Language Server', run: () => LanguageServerManager.restart() });
registerAction({ id: 'lsp.installCsharpLs', title: 'Install C# Language Server (csharp-ls)', category: 'Language Server', run: () => void installOrUpdateServer('csharp-ls') });
registerAction({ id: 'lsp.updateCsharpLs', title: 'Update C# Language Server (csharp-ls)', category: 'Language Server', run: () => void installOrUpdateServer('csharp-ls', { force: true }) });
registerAction({ id: 'lsp.installRoslyn', title: 'Download / Update Roslyn Language Server', category: 'Language Server', run: () => void installOrUpdateServer('roslyn', { force: true }) });
registerAction({ id: 'lsp.selectRoslynFolder', title: 'Select Roslyn Language Server Folder…', category: 'Language Server', run: () => void selectRoslynFolder() });
registerAction({ id: 'lsp.stop', title: 'Stop Language Server', category: 'Language Server', run: () => LanguageServerManager.stop() });
registerAction({ id: 'lsp.start', title: 'Start Language Server', category: 'Language Server', run: () => LanguageServerManager.ensureStarted(EditorService.activePath ?? undefined) });
registerAction({ id: 'lsp.showLog', title: 'Show Language Server Log', category: 'Language Server', run: () => void (window.location.hash = '#/dev/lsp') });
registerAction({
  id: 'lsp.organizeImports',
  title: 'Optimize Usings',
  category: 'Language Server',
  defaultKeys: ['Ctrl+Alt+O'],
  run: async () => {
    if (!(await LspService.organizeImports())) notify({ kind: 'info', title: 'Optimize Usings', message: 'Nothing to optimize (or the server is not running).', timeoutMs: 2500 });
  },
});

registerAction({
  id: 'lsp.undoLastWorkspaceEdit',
  title: 'Undo Last Multi-file Refactoring',
  category: 'Language Server',
  run: async () => {
    const r = await undoLastWorkspaceEdit();
    if (!r) return void notify({ kind: 'info', title: 'Undo Refactoring', message: 'No language-server refactoring to undo.', timeoutMs: 2500 });
    notify(r.skipped ? { kind: 'warning', title: `Partly undone: ${r.label}`, message: `${r.skipped} step(s) skipped because the file was edited afterwards.`, timeoutMs: 7000 } : { kind: 'info', title: `Undone: ${r.label}`, message: `${r.files} file${r.files === 1 ? '' : 's'} restored.`, timeoutMs: 3500 });
  },
});

docEvents.opened.event((doc) => {
  if (LANGS.has(doc.model.getLanguageId())) void LanguageServerManager.ensureStarted(doc.path);
});
listDocs().forEach((d) => LANGS.has(d.model.getLanguageId()) && void LanguageServerManager.ensureStarted(d.path));

// Breadcrumb symbols come from the server while it runs.
let symbolReg: { dispose(): void } | null = null;
LanguageServerManager.onDidStart.event(() =>
  void loadMonaco().then((monaco) => {
    symbolReg?.dispose();
    symbolReg = EditorService.registerSymbolSource(createSymbolSource(monaco));
    // Dev hook for the browser smoke tests / console experiments (`#/dev/lsp`).
    (globalThis as Record<string, unknown>).__kekenik = { monaco, LspService, LanguageServerManager, lspLogStore };
  }),
);
LanguageServerManager.onDidStop.event(() => {
  symbolReg?.dispose();
  symbolReg = null;
});

// Workspace changes: close → stop; "on-workspace-open" start mode; re-open → restart when C# files are open.
let prevRoot = useWorkspace.getState().root;
useWorkspace.subscribe((s) => {
  if (s.root === prevRoot) return;
  prevRoot = s.root;
  void (async () => {
    if (LanguageServerManager.running) await LanguageServerManager.stop();
    if (!s.root) return;
    const hasCsharp = listDocs().some((d) => LANGS.has(d.model.getLanguageId()));
    if (hasCsharp || getLspSettings().startMode === 'on-workspace-open') await LanguageServerManager.ensureStarted(`${s.root}/_`);
  })();
});
void useSettings;

import { registerSettings } from '@/features/settings/registry';
import { adaptLegacy } from '@/features/settings/adapters';
import { LSP_SETTING_DEFS } from './settings';
registerSettings(adaptLegacy(LSP_SETTING_DEFS));
