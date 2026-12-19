import type * as M from 'monaco-editor';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { executeAction } from '@/actions/registry';
import { candidateAt } from './extractScan';
import { installResxCompletion } from './xamlCompletion';

const CMD = 'kk.resx.extract';

/** Lightbulb entry (C# and XAML), editor context menu item and the `{x:Static res:Class.` completion contributor. */
export async function installLanguageHooks(): Promise<void> {
  installResxCompletion();
  const monaco = await loadMonaco();
  const at = (model: M.editor.ITextModel, range: M.Range): boolean => {
    const path = model.uri.scheme === 'file' ? decodeURIComponent(model.uri.path.replace(/^\//, '')) : model.uri.path;
    return candidateAt(path, model.getValue(), model.getOffsetAt(range.getStartPosition())) !== null;
  };
  monaco.editor.registerCommand(CMD, () => void executeAction('resx.extractToResource'));
  for (const lang of ['csharp', 'xaml']) {
    monaco.languages.registerCodeActionProvider(lang, {
      provideCodeActions(model, range) {
        if (!at(model, monaco.Range.lift(range))) return { actions: [], dispose() {} };
        return { actions: [{ title: 'Extract to resource…', kind: 'refactor.extract', command: { id: CMD, title: 'Extract to resource…' } }], dispose() {} };
      },
    }, { providedCodeActionKinds: ['refactor.extract'] });
  }
  registerEditorMenuContributor((ed) => {
    const model = ed.getModel();
    const pos = ed.getPosition();
    if (!model || !pos || !/\.(cs|xaml)$/i.test(model.uri.path)) return [];
    return at(model, monaco.Range.fromPositions(pos)) ? [{ id: 'resx-extract', label: 'Extract to Resource…', run: () => void executeAction('resx.extractToResource') }] : [];
  });
}
