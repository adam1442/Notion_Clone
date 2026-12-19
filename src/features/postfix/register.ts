import { registerAction } from '@/actions/registry';
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { notify } from '@/state/notifications.store';
import { POSTFIX_DEFINITIONS } from './settings';

/**
 * Postfix templates (`expr.if`). Nothing is loaded until the first C# model opens; then Monaco's provider is registered once.
 */
registerSettings(POSTFIX_DEFINITIONS);
registerSettingsPage({ path: ['Editor', 'Postfix Templates'], title: 'Postfix Templates', keywords: ['postfix', 'surround', 'snippet', 'foreach', 'var', 'if', 'template', 'expr'], load: () => import('./PostfixSettings'), showForm: true });

let started = false;
function start(): void {
  if (started) return;
  started = true;
  void Promise.all([import('@/features/editor/monaco/loader'), import('./provider')]).then(async ([loader, provider]) => {
    provider.registerPostfixProvider(await loader.loadMonaco());
  }).catch((e) => { started = false; console.warn('[postfix] provider registration failed', e); });
}

const watched = new WeakSet<object>();
function consider(doc: Doc): void {
  if (started) return;
  if (doc.model.getLanguageId() === 'csharp') { start(); return; }
  if (watched.has(doc.model)) return;
  watched.add(doc.model);
  doc.model.onDidChangeLanguage((e) => { if (e.newLanguage === 'csharp') start(); });
}
docEvents.opened.event(consider);
listDocs().forEach(consider);

registerAction({
  id: 'postfix.runSelfTests', title: 'Postfix Templates: Run Self-Tests', category: 'Settings', aliases: ['postfix', 'expression scan', 'self check'],
  run: async () => {
    const r = (await import('./selfTests')).runPostfixSelfTests();
    notify({ kind: r.failed.length ? 'error' : 'success', title: `Postfix self-tests: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 5).join('\n') || undefined });
  },
});
