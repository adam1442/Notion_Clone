import { registerAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import { registerSettings } from '@/features/settings/registry';
import { useServicesUi } from '@/features/services/servicesStore';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { useLayout } from '@/state/layout.store';
import { CodeBehindWidget } from './StatusWidget';
import { hostStarted, setHostBridge } from './hostBridge';
import { CODEBEHIND_DEFINITIONS } from './settings';
import { installDiagnosticFilter, setContextRequester } from './transform';

type Triggers = typeof import('./triggers');
let triggers: Promise<Triggers> | null = null;
const loadTriggers = (): Promise<Triggers> => (triggers ??= import('./triggers').then((m) => (m.installTriggers(), m)));

/**
 * Eager part of the code-behind support (XAML names ↔ C#): settings, actions, status widget, the diagnostics filter hook and the editor
 * menu entry. Everything else (name maps, Monaco providers, generation service, triggers) is imported when a XAML / code-behind
 * document opens.
 */
export function registerCodeBehind(ensureHost: () => Promise<unknown>, isHostStarted: () => boolean): void {
  setHostBridge(ensureHost, isHostStarted);
  registerSettings(CODEBEHIND_DEFINITIONS);
  statusBarWidgets.register({ id: 'xaml.codebehind', title: 'XAML generated code', align: 'right', priority: 46, component: CodeBehindWidget });
  installDiagnosticFilter();
  setContextRequester((path) => void import('./activate').then((a) => a.activateFor(path)));

  const regenerate = async (path?: string): Promise<void> => {
    await (await import('./generated/service')).regenerate({ reason: 'manual', path });
  };
  registerAction({
    id: 'xaml.regenerateGeneratedCode', title: 'Regenerate XAML Code / Reload Project', category: 'Code', aliases: ['xaml', 'x:Name', 'InitializeComponent', 'generated', 'markup compile'],
    menu: { path: ['Code'], order: 95, group: 'xaml' },
    run: (_ctx, args) => regenerate((args as { path?: string } | undefined)?.path),
  });
  registerAction({
    id: 'lsp.restoreAndReload', title: 'Restore & Reload Project (XAML code + language server)', category: 'Language Server', aliases: ['restore', 'reload', 'project', 'xaml'],
    run: async () => void (await (await import('./generated/service')).restoreAndReload()),
  });
  registerAction({
    id: 'lsp.showProjectLoadInfo', title: 'Show Project Load Info', category: 'Language Server', aliases: ['project load', 'diagnostics', 'generated', 'xaml'],
    run: () => {
      useServicesUi.getState().setTab('output');
      useServicesUi.getState().setOutput('projectLoad');
      useLayout.getState().showToolWindow('services');
    },
  });
  EditorService.registerEditorContribution((ed) => {
    const d = ed.addAction({
      id: 'xaml.regenerateGeneratedCode.editor', label: 'Regenerate XAML Code', contextMenuGroupId: 'navigation', contextMenuOrder: 4.6,
      precondition: 'editorLangId == xaml || (editorLangId == csharp && resourceFilename =~ /\\.xaml\\.cs$/)', run: () => void regenerate(),
    });
    return { dispose: () => d.dispose() };
  });

  const consider = (doc: Doc): void => {
    if (/\.xaml(\.cs)?$/i.test(doc.path) || (hostStarted() && /\.cs$/i.test(doc.path))) void loadTriggers();
  };
  docEvents.opened.event(consider);
  listDocs().forEach(consider);
}
