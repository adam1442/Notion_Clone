import type * as M from 'monaco-editor';
import { useSettings } from '@/state/settings.store';
import { isEnabled } from './enableOutput';

const CMD = 'kk.bindingErrors.enableOutput';
const APP_CLASS = /\bclass\s+App\s*:\s*(?:System\.Windows\.)?Application\b/;

/** Lightbulb entry on `App.xaml.cs` / the `App : Application` class. Cheap checks only (file name, small text scan). */
export function registerBindingOutputProvider(monaco: typeof M): M.IDisposable {
  const cmd = monaco.editor.registerCommand(CMD, () => void import('./applyEnable').then((m) => m.runEnableBindingOutput()));
  const provider = monaco.languages.registerCodeActionProvider('csharp', {
    provideCodeActions(model, _range, context) {
      if (context.trigger === 2 && useSettings.getState().values['system.powerSave'] === true) return undefined;
      if (model.getValueLength() > 60000) return undefined;
      const isAppFile = /(^|\/)App\.xaml\.cs$/i.test(model.uri.path);
      const text = model.getValue();
      if (!isAppFile && !APP_CLASS.test(text)) return undefined;
      if (isEnabled(text)) return undefined;
      return {
        actions: [{ title: 'Enable WPF binding error output', kind: 'quickfix', command: { id: CMD, title: 'Enable WPF binding error output' } } as M.languages.CodeAction],
        dispose() {},
      };
    },
  }, { providedCodeActionKinds: ['quickfix'] });
  return { dispose: () => { provider.dispose(); cmd.dispose(); } };
}
