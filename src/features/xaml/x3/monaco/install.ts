import type * as Monaco from 'monaco-editor';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { menuSeparator, type MenuItem } from '@/ui/contextMenu';
import { availableActions } from '../refactor/registry';
import { installX3Providers } from './providers';
import { buildCtx, runRefactor, setRunEnv, type RunEnv } from './runner';

/** Registers every X3 Monaco provider, the `xaml.x3.run` command and the editor context-menu submenu (called once by the XAML host). */
export function installX3(env: RunEnv): Monaco.IDisposable[] {
  setRunEnv(env);
  const m = env.monaco;
  const out: Monaco.IDisposable[] = installX3Providers(env);
  out.push(
    m.editor.registerCommand('xaml.x3.run', (_acc, id: string, uri: string, start: number, end: number) => {
      const model = m.editor.getModel(m.Uri.parse(uri));
      if (model) void runRefactor(env, id, model, start, end);
    }),
  );
  out.push(
    registerEditorMenuContributor((ed): MenuItem[] => {
      const model = ed.getModel();
      const sel = ed.getSelection();
      if (!model || !sel || model.getLanguageId() !== 'xaml' || !env.featuresOn(model)) return [];
      const start = model.getOffsetAt(sel.getStartPosition());
      const end = model.getOffsetAt(sel.getEndPosition());
      const list = availableActions(buildCtx(env, model, start, end));
      if (!list.length) return [];
      const items = list.map((a): MenuItem => ({ id: a.id, label: a.title, run: () => void runRefactor(env, a.id, model, start, end) }));
      return [menuSeparator('x3-refactor-sep'), { id: 'x3-refactor', label: 'Refactor', submenu: [{ id: 'x3-refactor-xaml', label: 'XAML', submenu: items }] }];
    }),
  );
  return out;
}
