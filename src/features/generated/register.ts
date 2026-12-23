import { adopter } from '@/core/registrationScope';
import { registerAction } from '@/actions/registry';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { registerDocBar } from '@/features/editor/ui/docBars';
import { registerExplorerMenuContributor } from '@/features/explorer/menus';
import { useProjects } from '@/features/project/projectStore';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { menuSeparator } from '@/ui/menuStore';
import { GeneratedBar } from './GeneratedBar';
import { GENERATED_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.generated` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Generated Sources viewer (agent 29). Heavy modules (scan, forClass, emitToggle, watcher) are imported on first use. */
  registerSettings(GENERATED_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Generated Sources'], title: 'Generated Sources', keywords: ['generated', 'g.cs', 'source generator', 'EmitCompilerGeneratedFiles', 'obj', 'xaml', 'toolkit'] });
  registerDocBar('generated', GeneratedBar);

  const MENU = ['Tools', 'Generated Sources'];
  const explorer = (): Promise<typeof import('@/features/explorer/tree')> => import('@/features/explorer/tree');

  registerAction({
    id: 'generated.showForClass', title: 'Show Generated Code for This Class', category: 'Navigate', icon: 'code', when: 'editorFocus',
    keys: { rider: ['Ctrl+Alt+Shift+G'], vs: ['Ctrl+Alt+Shift+G'], vscode: ['Ctrl+Alt+Shift+G'] },
    aliases: ['partial class', 'g.cs', 'InitializeComponent', 'ObservableProperty', 'RelayCommand', 'source generator output'],
    menu: { path: ['Navigate'], order: 45, group: 'decompile' },
    run: () => void import('./forClass').then((m) => m.showGeneratedForClass()),
  });
  registerAction({
    id: 'generated.toggleEmit', title: 'Emit Generated Files (toggle in project)…', category: 'Tools', aliases: ['EmitCompilerGeneratedFiles', 'CompilerGeneratedFilesOutputPath', 'source generator files'],
    menu: { path: MENU, order: 1, group: 'emit' },
    run: () => void import('./emitToggle').then((m) => m.toggleEmitGeneratedFiles()),
  });
  registerAction({
    id: 'generated.refresh', title: 'Refresh Generated Files', category: 'Tools', menu: { path: MENU, order: 2, group: 'emit' },
    run: () => void explorer().then((m) => m.explorerTree.refreshGenerated()),
  });

  registerAction({
    id: 'generated.selfChecks', title: 'Generated Sources: Run Self-Checks', category: 'Settings', aliases: ['emit generated files self test'],
    run: async () => { const [e, n] = await Promise.all([import('./emitPlan'), import('@/state/notifications.store')]); const r = e.runEmitSelfChecks(); n.notify({ kind: r.failed.length ? 'error' : 'success', title: `Generated self-checks: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 5).join('\n') || undefined }); },
  });

  registerExplorerMenuContributor('generated', (nodes) => {
    if (nodes.length !== 1) return [];
    const n = nodes[0];
    if (n.kind === 'generated' && n.data?.root) return [{ id: 'gen:refresh', label: 'Refresh Generated Files', run: () => void explorer().then((m) => m.explorerTree.refreshGenerated(n.projectPath)) }];
    if (n.kind !== 'project' || !n.path) return [];
    const path = n.path;
    return [menuSeparator('gen:sep'), { id: 'gen:emit', label: 'Emit Generated Files…', run: () => void import('./emitToggle').then((m) => m.toggleEmitGeneratedFiles(path)) }];
  });

  registerEditorMenuContributor(() => [{ id: 'generated.forClass', label: 'Show Generated Code for This Class', run: () => void import('@/actions/registry').then((m) => m.executeAction('generated.showForClass')) }]);

  // Watchers are bounded and only exist for expanded Generated nodes; drop them when the workspace changes.
  const adopt = adopter();
  void import('./watch').then((w) => {
    w.setGeneratedRefresher((p) => void explorer().then((m) => m.explorerTree.refreshGenerated(p)));
    adopt({ dispose: useProjects.subscribe((s, prev) => { if (s.descriptor !== prev.descriptor) w.stopGeneratedWatchers(); }) });
    adopt({ dispose: () => w.stopGeneratedWatchers() });
  });
}
