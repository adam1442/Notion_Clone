import { registerAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerSettings } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { PROJECT_DEFINITIONS } from './runtime/settings';
import { WpfIndexWidget } from './runtime/ui';

type Related = import('./runtime/actions').RelatedAction;

/**
 * Eager part of the project intelligence (settings, status widget, actions): a few descriptors only. The index, providers and Monaco
 * bridge live in `./runtime/*` and `./providers/*`, which load with the XAML host when the first XAML file opens.
 */
export function registerProjectFeatures(ensureHost: () => Promise<unknown>): void {
  registerSettings(PROJECT_DEFINITIONS);
  statusBarWidgets.register({ id: 'xaml.project', title: 'WPF index', align: 'right', priority: 43, component: WpfIndexWidget });
  const run = (kind: Related) => async (): Promise<void> => {
    await ensureHost();
    await (await import('./runtime/actions')).goRelated(kind);
  };
  const defs: { id: string; title: string; kind: Related; order: number; keys?: Record<'rider' | 'vs' | 'vscode', string[]> }[] = [
    { id: 'xaml.goToRelated', title: 'Go to Related (XAML ↔ Code-Behind ↔ ViewModel)…', kind: 'any', order: 70, keys: { rider: ['Ctrl+Alt+Home'], vs: ['Ctrl+Alt+Home'], vscode: ['Ctrl+Alt+Home'] } },
    { id: 'xaml.goToCodeBehind', title: 'Go to Code-Behind / XAML', kind: 'codeBehind', order: 71, keys: { rider: ['Ctrl+Alt+Shift+Home'], vs: ['Ctrl+Alt+Shift+Home'], vscode: ['Ctrl+Alt+Shift+Home'] } },
    { id: 'xaml.goToViewModel', title: 'Go to ViewModel / Views', kind: 'viewModel', order: 72 },
    { id: 'xaml.goToResourceDictionary', title: 'Go to Resource Dictionary', kind: 'dictionary', order: 73 },
  ];
  for (const d of defs) {
    registerAction({ id: d.id, title: d.title, category: 'Navigate', aliases: ['related', 'code-behind', 'viewmodel', 'xaml'], ...(d.keys ? { keys: d.keys } : {}), menu: { path: ['Navigate'], order: d.order, group: 'xaml' }, run: run(d.kind) });
  }
  registerAction({
    id: 'xaml.rebuildProjectIndex', title: 'XAML: Rebuild WPF Project Index', category: 'Editor',
    run: async () => {
      await ensureHost();
      (await import('./runtime/service')).getRuntime()?.rebuild();
    },
  });
  EditorService.registerEditorContribution((ed) => {
    const d = ed.addAction({
      id: 'xaml.goToRelated', label: 'Go to Related (XAML / Code-Behind / ViewModel)…', contextMenuGroupId: 'navigation', contextMenuOrder: 4.5,
      precondition: 'editorLangId == xaml || editorLangId == csharp', run: () => void run('any')(),
    });
    return { dispose: () => d.dispose() };
  });
}
