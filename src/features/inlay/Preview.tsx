import { useEffect, useRef } from 'react';
import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { getEditorSettings } from '@/features/editor/editorSettings';
import { codeLensEditorOptions } from '@/features/codelens/monacoOptions';
import { getCodeLensSettings } from '@/features/codelens/settings';
import { useSettings } from '@/state/settings.store';
import { startCodeLensAppearance } from '@/features/codelens/appearance';
import { inlayEditorOption } from './monacoOptions';
import { startInlayAppearance } from './appearance';
import { getInlaySettings } from './settings';

/** Read-only Monaco with sample C# and SYNTHETIC hints/lenses (no server involved) for the appearance pages. */
const INLAY_SAMPLE = `class Demo
{
    int Add(int a, int b) => a + b;

    void Main()
    {
        var total = Add(1, 2);
        var names = new List<string>();
        Greet("Ali", 3);
        Func<int, int> twice = x => x * 2;
    }
}
`;
const LENS_SAMPLE = `public interface IInvoiceService
{
    decimal Total(Invoice invoice);
}

public partial class MainWindow : Window
{
    public MainViewModel Vm { get; }

    private void Save_Click(object sender, RoutedEventArgs e)
    {
    }
}
`;

const changed = new Emitter<void>();
let registered = false;
const isPreview = (m: M.editor.ITextModel, mode: string): boolean => m.uri.scheme === 'inmemory' && m.uri.path.endsWith(`kk-preview/${mode}.cs`);

function ensureProviders(monaco: typeof M): void {
  if (registered) return;
  registered = true;
  monaco.editor.registerCommand('kk.preview.noop', () => undefined);
  monaco.languages.registerInlayHintsProvider('csharp', {
    onDidChangeInlayHints: (cb) => ({ dispose: changed.event(() => cb()) }),
    provideInlayHints(model) {
      if (!isPreview(model, 'inlay')) return undefined;
      const s = getInlaySettings();
      const hints: M.languages.InlayHint[] = [];
      const at = (line: number, token: string, after: boolean): M.IPosition => ({ lineNumber: line, column: model.getLineContent(line).indexOf(token) + 1 + (after ? token.length : 0) });
      const P = monaco.languages.InlayHintKind.Parameter;
      const T = monaco.languages.InlayHintKind.Type;
      if (s.paramNames && s.paramLiterals) hints.push({ label: 'a:', position: at(7, '1,', false), kind: P, paddingRight: true }, { label: 'b:', position: at(7, '2)', false), kind: P, paddingRight: true }, { label: 'name:', position: at(9, '"Ali"', false), kind: P, paddingRight: true }, { label: 'times:', position: at(9, '3)', false), kind: P, paddingRight: true });
      if (s.typeVar) hints.push({ label: ': int', position: at(7, 'total', true), kind: T, paddingLeft: true }, { label: ': List<string>', position: at(8, 'names', true), kind: T, paddingLeft: true });
      if (s.typeLambda) hints.push({ label: 'int ', position: at(10, 'x =>', false), kind: T, paddingRight: true });
      return { hints, dispose() {} };
    },
  });
  monaco.languages.registerCodeLensProvider('csharp', {
    onDidChange: (cb) => ({ dispose: changed.event(() => cb(undefined as never)) }),
    provideCodeLenses(model) {
      if (!isPreview(model, 'codelens')) return undefined;
      const s = getCodeLensSettings();
      const lenses: M.languages.CodeLens[] = [];
      const add = (line: number, title: string): void => {
        lenses.push({ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 2 }, command: { id: 'kk.preview.noop', title, tooltip: title } });
      };
      if (s.references) { add(1, '3 references'); add(3, s.hideZero ? '2 references' : '0 references'); add(6, '1 reference'); add(10, '1 reference'); }
      if (s.implementations) { add(1, '2 implementations'); add(3, '2 implementations'); }
      if (s.git) { add(1, 'Ali, 3 days ago'); add(6, 'Sara, 2 weeks ago'); }
      if (s.wpfCodeBehind) { add(6, 'Go to XAML'); add(6, '12 named elements'); }
      if (s.wpfHandlers) add(10, 'Used by Button.Click in MainWindow.xaml:12');
      return { lenses, dispose() {} };
    },
    resolveCodeLens: (_m, l) => l,
  });
}

export default function PreviewEditor({ mode }: { mode: 'inlay' | 'codelens' }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let dead = false;
    const cleanup: (() => void)[] = [];
    void loadMonaco().then((monaco) => {
      if (dead || !host.current) return;
      startInlayAppearance();
      startCodeLensAppearance();
      ensureProviders(monaco);
      const uri = monaco.Uri.parse(`inmemory://kk-preview/${mode}.cs`);
      const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(mode === 'inlay' ? INLAY_SAMPLE : LENS_SAMPLE, 'csharp', uri);
      const fs = getEditorSettings().fontSize;
      const ed = monaco.editor.create(host.current, {
        model, readOnly: true, domReadOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, contextmenu: false,
        fontSize: fs, lineNumbers: 'on', folding: false, renderLineHighlight: 'none', scrollbar: { vertical: 'hidden', horizontal: 'hidden' }, padding: { top: 6, bottom: 6 },
        inlayHints: inlayEditorOption(fs, false), ...codeLensEditorOptions(fs, false),
      });
      const apply = (): void => {
        ed.updateOptions({ inlayHints: inlayEditorOption(fs, false), ...codeLensEditorOptions(fs, false) });
        changed.fire();
      };
      const off = useSettings.subscribe(apply);
      cleanup.push(off, () => ed.dispose(), () => model.dispose());
    });
    return () => { dead = true; cleanup.forEach((f) => f()); };
  }, [mode]);
  return <div ref={host} style={{ height: mode === 'inlay' ? 220 : 270, border: '1px solid rgba(128,128,128,.35)', borderRadius: 4, margin: '6px 0 12px' }} aria-label={`${mode} preview`} />;
}
