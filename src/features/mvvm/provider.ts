import type * as M from 'monaco-editor';
import { useSettings } from '@/state/settings.store';
import { mvvmEnabled, offersFor, runMvvm } from './apply';

const CMD = 'kk.mvvm.apply';

/**
 * Lightbulb / Ctrl+. provider for C#. Offers are computed by the same planners that apply them, so an offered action always
 * has a valid edit. Automatic (lightbulb) requests are skipped in Power Save Mode; explicit invocations always work.
 */
export function registerMvvmProvider(monaco: typeof M): M.IDisposable {
  const cmd = monaco.editor.registerCommand(CMD, (_a, uri: string, id: string, s: number, e: number) => {
    const model = monaco.editor.getModel(monaco.Uri.parse(uri));
    if (model) void runMvvm(model, id, s, e);
  });
  const provider = monaco.languages.registerCodeActionProvider('csharp', {
    provideCodeActions(model, range, context) {
      if (!mvvmEnabled()) return undefined;
      if (context.trigger === 2 && useSettings.getState().values['system.powerSave'] === true) return undefined;
      const s = model.getOffsetAt(range.getStartPosition());
      const e = model.getOffsetAt(range.getEndPosition());
      const offers = offersFor(model, s, e);
      if (!offers.length) return undefined;
      return {
        actions: offers.map((o): M.languages.CodeAction => ({ title: o.title, kind: 'refactor.rewrite', command: { id: CMD, title: o.title, arguments: [model.uri.toString(), o.id, s, e] } })),
        dispose() {},
      };
    },
  }, { providedCodeActionKinds: ['refactor', 'refactor.rewrite', 'refactor.extract'] });
  return { dispose: () => { provider.dispose(); cmd.dispose(); } };
}
