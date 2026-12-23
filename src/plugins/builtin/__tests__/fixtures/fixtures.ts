import type { PluginModule } from '../../../api/types';
import type { BuiltinPlugin } from '../../../host/types';
import { ICON_SVG } from '../../../__tests__/helpers';

/** Test-only Tier A plugins (NOT registered in the application catalog). */

export function builtinManifest(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1, id, displayName: id.split('.')[1], version: '1.0.0', publisher: 'Kekenik', description: 'fixture', kind: 'builtin',
    engines: { kekenik: '>=0.0.1', api: 1 }, icon: 'icon.svg', readme: 'README.md', activationEvents: ['onStartup'], ...over,
  };
}

export function makeBuiltin(manifest: Record<string, unknown>, mod: PluginModule<unknown>, files?: Record<string, string>): BuiltinPlugin & { loads: number } {
  const plugin = {
    manifest,
    loads: 0,
    load: async () => {
      plugin.loads++;
      return { default: mod };
    },
    assets: { icon: ICON_SVG, readme: '# fixture', files },
  };
  return plugin;
}

/** A well-behaved plugin: everything goes through ctx.subscriptions semantics. */
export const demoModule = (calls: string[] = []): PluginModule<unknown> => ({
  activate(ctx) {
    calls.push('activate');
    ctx.subscriptions.add(ctx.commands.register(`${ctx.manifest.id}.hello`, () => calls.push('hello')));
    ctx.log.info('hello from demo');
  },
  deactivate() {
    calls.push('deactivate');
  },
});

/** A deliberately leaky plugin: registers everything and never keeps (or disposes) a single handle. */
export const leakyModule: PluginModule<unknown> = {
  activate(ctx) {
    ctx.commands.register(`${ctx.manifest.id}.leak`, () => undefined);
    ctx.languages.registerHoverProvider('xyz', { provideHover: () => null });
    ctx.languages.registerCompletionItemProvider('xyz', { provideCompletionItems: () => [] });
    ctx.languages.registerDocumentSemanticTokensProvider('xyz', { legend: { tokenTypes: [], tokenModifiers: [] }, provideDocumentSemanticTokens: () => null });
    ctx.languages.createDiagnosticCollection('leak');
    ctx.languages.registerLanguage({ id: 'leaky', extensions: ['.leaky'] });
    const item = ctx.window.statusBar.createItem({ id: 'leak' });
    item.text = 'leak';
    ctx.settings.onDidChange('x', () => undefined);
    ctx.editor.onDidOpenDocument(() => undefined);
  },
};

export const failingModule: PluginModule<unknown> = {
  activate() {
    throw new Error('activation exploded');
  },
};

export const hangingModule: PluginModule<unknown> = {
  activate: () => new Promise<void>(() => undefined),
};
