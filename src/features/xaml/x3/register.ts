import { executeAction, registerAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerSettings } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { X3_DEFINITIONS } from './settings';
import type { RunEnv } from './monaco/runner';
import { XamlToolsWidget } from './StatusWidget';

/** Eager part of X3: settings, actions, menus, the Resource Explorer descriptor, the status widget. Heavy code is imported on demand. */
export function registerX3(ensureHost: () => Promise<unknown>): void {
  registerSettings(X3_DEFINITIONS);
  statusBarWidgets.register({ id: 'xaml.x3', title: 'XAML tools', align: 'right', priority: 45, component: XamlToolsWidget });
  toolWindows.register({ id: 'wpfResources', category: 'WPF & XAML', defaultVisible: false, description: 'Resource dictionaries, styles and brushes.', title: 'WPF Resources', icon: 'palette', anchor: 'right', stripeGroup: 'top', defaultSize: 340, component: () => import('./explorer/Panel') });

  const withEditor = async <T,>(fn: (c: { env: RunEnv; model: import('monaco-editor').editor.ITextModel; start: number; end: number }) => Promise<T>): Promise<T | undefined> => {
    await ensureHost();
    const runner = await import('./monaco/runner');
    const env = runner.getRunEnv();
    const ed = EditorService.activeEditor;
    const model = ed?.getModel();
    const sel = ed?.getSelection();
    if (!env || !model || !sel || model.getLanguageId() !== 'xaml') {
      notify({ kind: 'info', title: 'XAML', message: 'Open a XAML file and place the caret in it first.', timeoutMs: 3000 });
      return undefined;
    }
    return fn({ env, model, start: model.getOffsetAt(sel.getStartPosition()), end: model.getOffsetAt(sel.getEndPosition()) });
  };

  const direct = (id: string) => (): Promise<unknown> => withEditor(async (c) => (await import('./monaco/runner')).runRefactor(c.env, id, c.model, c.start, c.end));
  const choose = (title: string, ids: string[]) => (): Promise<unknown> =>
    withEditor(async (c) => {
      const [{ buildCtx, runRefactor }, { actionById }, { showPick }] = await Promise.all([import('./monaco/runner'), import('./refactor/registry'), import('./ui/PickDialog')]);
      const ctx = buildCtx(c.env, c.model, c.start, c.end);
      const items = ids.map((id) => actionById(id)).filter((a) => !!a && a.available(ctx)).map((a) => ({ label: a!.title, value: a!.id }));
      if (!items.length) return notify({ kind: 'info', title, message: 'Nothing applicable at the caret.', timeoutMs: 3000 });
      const id = items.length === 1 ? items[0].value : await showPick(title, items);
      return id ? runRefactor(c.env, id, c.model, c.start, c.end) : undefined;
    });

  type Keys = Partial<Record<'rider' | 'vs' | 'vscode', string[]>>;
  const R = (id: string, title: string, run: () => Promise<unknown>, order: number, keys?: Keys): void => {
    registerAction({ id, title, category: 'Refactor', aliases: ['xaml', 'wpf', 'refactor'], keys, menu: { path: ['Refactor'], order, group: 'xaml' }, run: () => void run() });
  };
  registerAction({
    id: 'xaml.format', title: 'XAML: Reformat Code', category: 'Code', aliases: ['format', 'xaml', 'styler'],
    run: () => void withEditor(async () => EditorService.activeEditor?.getAction('editor.action.formatDocument')?.run()),
  });
  R('xaml.wrapWith', 'XAML: Wrap with…', choose('Wrap with', ['xaml.wrapWithGrid', 'xaml.wrapWithStackPanel', 'xaml.wrapWithBorder', 'xaml.wrapWithScrollViewer', 'xaml.wrapWithViewbox']), 40, { rider: ['Ctrl+Alt+T'], vs: ['Ctrl+K Ctrl+S'], vscode: ['Ctrl+Alt+W'] });
  R('xaml.unwrap', 'XAML: Unwrap Container', direct('xaml.unwrap'), 41);
  R('xaml.convertAttributeToElement', 'XAML: Convert Attribute ↔ Property Element', choose('Convert', ['xaml.convertAttributeToElement', 'xaml.convertElementToAttribute']), 42);
  R('xaml.extractResource', 'XAML: Extract to Resource…', direct('xaml.extractResource'), 43);
  R('xaml.extractStyle', 'XAML: Extract Style…', direct('xaml.extractStyle'), 44);
  R('xaml.fixXmlns', 'XAML: Fix xmlns (add missing / remove unused / sort)…', choose('Fix xmlns', ['xaml.addMissingXmlns', 'xaml.removeUnusedXmlns', 'xaml.sortXmlns']), 45);
  R('xaml.generateName', 'XAML: Generate x:Name…', direct('xaml.generateName'), 46);
  registerAction({ id: 'wpf.openResourceExplorer', title: 'Open WPF Resources', category: 'View', aliases: ['resources', 'xaml', 'dictionary'], menu: { path: ['View', 'Tool Windows'], order: 90, group: 'wpf' }, run: () => useLayout.getState().showToolWindow('wpfResources') });
  void executeAction;
}
