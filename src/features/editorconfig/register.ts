import { registerAction } from '@/actions/registry';
import { registerSettings } from '@/features/settings/registry';
import { notify } from '@/state/notifications.store';
import { EDITORCONFIG_DEFINITIONS } from './settings';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.editorconfig` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /**
   * Visual .editorconfig editor (agent 28). Startup cost: settings definitions + a few action descriptors.
   * The overlay (mounted by GroupView) only runs a regex for other files; the editor itself is lazy.
   */
  registerSettings(EDITORCONFIG_DEFINITIONS);

  const pathArg = (x: unknown): string | undefined => (x && typeof x === 'object' && typeof (x as { path?: unknown }).path === 'string' ? (x as { path: string }).path : undefined);

  async function targetPath(explicit?: string): Promise<string | null> {
    const [{ EditorService }, { isEditorConfigPath }] = await Promise.all([import('@/features/editor/service/EditorService'), import('./ecStore')]);
    const p = explicit ?? EditorService.activePath;
    return isEditorConfigPath(p) ? p : null;
  }

  registerAction({
    id: 'editorconfig.toggleVisual',
    title: 'Toggle Visual / Raw .editorconfig Editor',
    category: 'Editor',
    aliases: ['editorconfig visual', 'code style editor', 'naming rules'],
    keys: { rider: ['Ctrl+Alt+Shift+E'], vs: ['Ctrl+Alt+Shift+E'], vscode: ['Ctrl+Alt+Shift+E'] },
    menu: { path: ['Tools'], order: 80, group: 'editorconfig' },
    run: async (ctx) => {
      const p = await targetPath(pathArg(ctx.args));
      if (!p) return void notify({ kind: 'info', title: '.editorconfig', message: 'Open an .editorconfig file first.' });
      const [{ useEcView }, { normalizeKey }, { getSetting }] = await Promise.all([import('./ecStore'), import('@/platform/path'), import('@/features/settings/api')]);
      const cur = useEcView.getState().visual[normalizeKey(p)] ?? getSetting<boolean>('editorconfig.openInVisual');
      useEcView.getState().set(p, !cur);
    },
  });

  registerAction({
    id: 'editorconfig.openVisual',
    title: 'Open .editorconfig in Visual Editor',
    category: 'Editor',
    aliases: ['edit editorconfig'],
    run: async (ctx) => {
      const { EditorService } = await import('@/features/editor/service/EditorService');
      const { useEcView } = await import('./ecStore');
      const p = pathArg(ctx.args);
      if (!p) return void notify({ kind: 'info', title: '.editorconfig', message: 'Choose an .editorconfig file.' });
      useEcView.getState().set(p, true);
      await EditorService.openFile(p);
    },
  });

  registerAction({
    id: 'editorconfig.createForSolution',
    title: 'Create .editorconfig for This Solution…',
    category: 'Editor',
    aliases: ['new editorconfig', 'code style file'],
    menu: { path: ['Tools'], order: 81, group: 'editorconfig' },
    run: async () => {
      const [{ createForSolutionFlow }, { EditorService }, { useEcView }] = await Promise.all([import('./ecFlows'), import('@/features/editor/service/EditorService'), import('./ecStore')]);
      const p = await createForSolutionFlow();
      if (!p) return;
      useEcView.getState().set(p, true);
      await EditorService.openFile(p);
    },
  });
}
