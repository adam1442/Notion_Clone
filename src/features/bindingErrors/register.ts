import { adopter } from '@/core/registrationScope';
import { toDisposable } from '@/core/disposable';
import { registerAction } from '@/actions/registry';
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { BindingErrorsWidget } from './widget';
import { BINDING_ERROR_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.bindingerrors` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** WPF Binding Errors (agent 24): lazy tool window, status badge, helper code action, self-checks. */
  registerSettings(BINDING_ERROR_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Binding Errors'], title: 'Binding Errors', keywords: ['wpf', 'binding', 'trace', 'PresentationTraceSources', 'xaml', 'datacontext'] });
  toolWindows.register({ id: 'bindingErrors', category: 'WPF & XAML', defaultVisible: false, description: 'WPF data binding errors from the output.', title: 'Binding Errors', icon: 'warning', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, component: () => import('./BindingErrorsPanel') });
  statusBarWidgets.register({ id: 'bindingErrors', title: 'WPF Binding Errors', align: 'right', priority: 55, component: BindingErrorsWidget });

  // Monaco's provider is registered lazily; `stopped` makes late callbacks a no-op after the plugin was disabled.
  const adopt = adopter();
  let stopped = false;
  adopt(toDisposable(() => { stopped = true; }));
  let started = false;
  function start(): void {
    if (started || stopped) return;
    started = true;
    void Promise.all([import('@/features/editor/monaco/loader'), import('./provider')]).then(async ([loader, provider]) => {
      adopt(provider.registerBindingOutputProvider(await loader.loadMonaco()));
    }).catch((e) => { started = false; console.warn('[bindingErrors] provider registration failed', e); });
  }
  const watched = new WeakSet<object>();
  function consider(doc: Doc): void {
    if (started) return;
    if (doc.model.getLanguageId() === 'csharp') { if (/App\.xaml\.cs$/i.test(doc.path)) start(); return; }
    if (watched.has(doc.model)) return;
    watched.add(doc.model);
    doc.model.onDidChangeLanguage((e) => { if (e.newLanguage === 'csharp' && /App\.xaml\.cs$/i.test(doc.path)) start(); });
  }
  docEvents.opened.event(consider);
  listDocs().forEach(consider);

  registerAction({
    id: 'wpf.enableBindingErrorOutput', title: 'Enable WPF Binding Error Output', category: 'Run', aliases: ['binding errors', 'PresentationTraceSources', 'wpf trace', 'ConsoleTraceListener'],
    menu: { path: ['Run'], order: 90, group: 'wpf' },
    run: () => void import('./applyEnable').then((m) => m.runEnableBindingOutput()),
  });
  registerAction({ id: 'bindingErrors.open', title: 'Binding Errors', category: 'View', aliases: ['wpf binding', 'data binding errors'], run: () => useLayout.getState().showToolWindow('bindingErrors') });
  registerAction({ id: 'bindingErrors.clear', title: 'Binding Errors: Clear', category: 'Run', run: () => void import('./store').then((m) => m.clearAll()) });
  registerAction({
    id: 'bindingErrors.runSelfChecks', title: 'Binding Errors: Run Parser Self-Checks', category: 'Settings', aliases: ['binding parser self test'],
    run: async () => {
      const [a, b] = await Promise.all([import('./selfChecks'), import('./enableOutput')]);
      const r1 = a.runBindingParserSelfChecks();
      const r2 = b.runEnableOutputChecks();
      const failed = [...r1.failed, ...r2.failed];
      notify({ kind: failed.length ? 'error' : 'success', title: `Binding self-checks: ${r1.passed + r2.passed} passed, ${failed.length} failed`, message: failed.slice(0, 5).join('\n') || undefined });
    },
  });
}
