import { registerAction } from '@/actions/registry';
import { docEvents } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerSettings } from '@/features/settings/registry';
import { notify } from '@/state/notifications.store';
import { isResxPath, useResxView } from './customEditor';
import { RESX_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.resx` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /**
   * .resx grid editor, Designer generation, Extract to resource, reports (agent 23).
   * Startup cost: settings definitions, a few action descriptors and one document-opened listener.
   * Everything else (grid, Monaco providers, completion contributor, reports) loads on first use.
   */
  registerSettings(RESX_DEFINITIONS);

  const KEYS_EXTRACT = ['Ctrl+Alt+Shift+X'];
  interface Args { path?: string }
  const argsOf = (x: unknown): Args => (x && typeof x === 'object' ? (x as Args) : {});
  const resxPathOf = (x: unknown): string | null => {
    const p = argsOf(x).path ?? EditorService.activePath;
    return isResxPath(p) ? p : null;
  };
  const needResx = (): void => void notify({ kind: 'info', title: 'Resources', message: 'Select or open a .resx file first.', timeoutMs: 2500 });

  let hooks: Promise<void> | null = null;
  /** First C# / XAML document: Monaco code actions, editor context menu entry and the x:Static completion contributor. */
  function installLanguageHooks(): Promise<void> {
    hooks ??= import('./languageHooks').then((m) => m.installLanguageHooks());
    return hooks;
  }
  docEvents.opened.event((doc) => {
    if (/\.(cs|xaml)$/i.test(doc.path)) void installLanguageHooks();
  });

  registerAction({
    id: 'resx.generateDesigner',
    title: 'Generate Resource Designer (.Designer.cs)',
    category: 'Resources',
    aliases: ['resx', 'strongly typed resources', 'ResXFileCodeGenerator', 'localization'],
    menu: { path: ['Tools'], order: 60, group: 'resx' },
    run: async (ctx) => {
      const p = resxPathOf(ctx.args);
      if (!p) return needResx();
      const { generateDesignerFor } = await import('./designerService');
      await generateDesignerFor(p, { withMetadata: true });
    },
  });

  registerAction({
    id: 'resx.toggleView',
    title: 'Resources: Toggle Grid / XML View',
    category: 'Resources',
    aliases: ['resx xml', 'resource grid'],
    keys: { rider: ['Ctrl+Alt+Shift+G'], vs: ['Ctrl+Alt+Shift+G'], vscode: ['Ctrl+Alt+Shift+G'] },
    run: (ctx) => {
      const p = resxPathOf(ctx.args);
      if (!p) return needResx();
      const on = !useResxView.getState().xml[p.toLowerCase().replace(/\\/g, '/')];
      useResxView.getState().setXml(p, on);
    },
  });

  registerAction({
    id: 'resx.findMissing',
    title: 'Find Missing Translations…',
    category: 'Resources',
    aliases: ['localization report', 'missing resx', 'translations'],
    menu: { path: ['Tools'], order: 61, group: 'resx' },
    run: () => import('./reports').then((m) => m.showMissingReport()),
  });

  registerAction({
    id: 'resx.findUnused',
    title: 'Find Unused Resources (best-effort)…',
    category: 'Resources',
    aliases: ['unused strings', 'resx cleanup'],
    menu: { path: ['Tools'], order: 62, group: 'resx' },
    run: (ctx) => import('./reports').then((m) => m.showUnusedReport(resxPathOf(ctx.args) ?? undefined)),
  });

  registerAction({
    id: 'resx.extractToResource',
    title: 'Extract String to Resource…',
    category: 'Resources',
    aliases: ['localize string', 'move string to resx', 'x:Static'],
    keys: { rider: KEYS_EXTRACT, vs: KEYS_EXTRACT, vscode: KEYS_EXTRACT },
    when: 'editorFocus',
    menu: { path: ['Tools'], order: 63, group: 'resx' },
    run: async () => {
      await installLanguageHooks();
      await import('./extract').then((m) => m.runExtract());
    },
  });
}
