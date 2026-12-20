import type * as M from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { completionAdapter } from '@/features/lsp/adapters/completion';
import { formattingAdapter } from '@/features/lsp/adapters/formatting';
import { useSettings } from '@/state/settings.store';
import { attachCSharpEditing, registerEditingCommands } from '@/features/editor/intelligence/attach';
import { buildEditorOptions, resolveEditorSettings } from '@/features/editor/editorSettings';
import { complete, resolve, type Pos } from './fakeRoslyn';

interface Harness {
  monaco: typeof M; ed: M.editor.IStandaloneCodeEditor;
  setDoc(textWithCaret: string): void; state(): { text: string; line: number; col: number };
  latency: number; calls: { method: string; ch?: string }[]; onType: Record<string, string>;
  setSetting(key: string, v: boolean): void;
}
const w = window as unknown as { __kk?: Harness; __ready?: boolean };

void (async () => {
  const monaco = await loadMonaco();
  const model = monaco.editor.createModel('', 'csharp', monaco.Uri.parse('file:///C:/Example/App.xaml.cs'));
  const ed = monaco.editor.create(document.getElementById('ed') as HTMLElement, { model, theme: 'vs-dark', automaticLayout: true, ...buildEditorOptions(resolveEditorSettings({}), { persian: false, large: 'normal', readOnly: false }) });
  registerEditingCommands(monaco);
  attachCSharpEditing(monaco, ed);
  const h: Harness = {
    monaco, ed, latency: 0, calls: [], onType: {},
    setDoc(t) {
      const off = t.indexOf('|');
      model.setValue(t.replace('|', ''));
      ed.focus();
      const p = model.getPositionAt(off);
      ed.setPosition(p);
      model.pushStackElement();
    },
    state() { const p = ed.getPosition() as M.Position; return { text: model.getValue(), line: p.lineNumber, col: p.column }; },
    setSetting(key, v) { useSettings.getState().setValue(`editor.${key}`, v); ed.updateOptions(buildEditorOptions(resolveEditorSettings(useSettings.getState().values), { persian: false, large: 'normal', readOnly: false })); },
  };
  const uri = 'file:///C:/Example/App.xaml.cs';
  const client = {
    options: (m: string) => (m === 'textDocument/completion' ? { triggerCharacters: ['.'], resolveProvider: true, allCommitCharacters: [' ', '(', '.', ';'] } : m === 'textDocument/onTypeFormatting' ? { firstTriggerCharacter: ';', moreTriggerCharacter: ['}', '\n'] } : undefined),
    supports: () => true,
    async request(method: string, params: Record<string, unknown>): Promise<unknown> {
      h.calls.push({ method, ch: params.ch as string | undefined });
      if (method === 'textDocument/completion') return complete(model.getValue(), params.position as Pos);
      if (method === 'completionItem/resolve') { if (h.latency) await new Promise((r) => setTimeout(r, h.latency)); return resolve(params, model.getValue(), uri); }
      if (method === 'textDocument/onTypeFormatting') {
        const p = params.position as Pos;
        const line = model.getLineContent(p.line + 1);
        const fixed = h.onType[line.trim()];
        return fixed === undefined ? [] : [{ range: { start: { line: p.line, character: 0 }, end: { line: p.line, character: line.length } }, newText: line.slice(0, line.length - line.trimStart().length) + fixed }];
      }
      return null;
    },
  };
  const ctx = { monaco, client, sync: { isOpen: () => true }, languages: ['csharp'], settings: () => ({ completionSnippets: true, formatOnType: true }) } as never;
  completionAdapter(ctx);
  formattingAdapter(ctx);
  w.__kk = h;
  w.__ready = true;
})();
