/**
 * Roslyn *protocol emulation* used only by the browser E2E harness (scripts/editor-intel-e2e.mjs). The payload shapes follow
 * dotnet/roslyn `CompletionResultFactory.cs`: complex items (override) are listed with a no-op `textEditText` (= typed text) and
 * only `completionItem/resolve` returns `roslyn.client.completionComplexEdit`; generic labels carry a `<>` suffix; commit
 * characters come from itemDefaults. It is NOT the real C# language server (see docs/TAURI_HANDOFF.md).
 */
export interface Pos { line: number; character: number }
const COMMIT = [' ', '{', '(', '[', '<', '.', ',', ';', ':', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~', '=', '"', "'"];
const md = (sig: string, extra = ''): { kind: string; value: string } => ({ kind: 'markdown', value: `\`\`\`csharp\n${sig}\n\`\`\`${extra}` });

interface Spec { label: string; kind: number; text?: string; sig?: string; extra?: string; filter?: string }
const GENERAL: Spec[] = [
  { label: 'InitializeComponent', kind: 2, sig: 'void MainWindow.InitializeComponent()' },
  { label: 'CreateWindow', kind: 2, sig: 'Window MainWindow.CreateWindow(string title, int width)' },
  { label: 'Show', kind: 2, sig: 'void Window.Show()', extra: '\n(+ 1 overload)' },
  { label: 'Refresh', kind: 2, sig: 'void MainWindow.Refresh()' },
  { label: 'GetTitle', kind: 2, sig: 'string MainWindow.GetTitle()' },
  { label: 'Log', kind: 2, sig: 'void MainWindow.Log(string message, int level = 0)' },
  { label: 'Tick', kind: 2, sig: 'void MainWindow.Tick(int count = 1, bool force = false)' },
  { label: 'GetRequiredService<>', kind: 2, text: 'GetRequiredService', sig: 'T ServiceProviderServiceExtensions.GetRequiredService<T>(this IServiceProvider provider)' },
  { label: 'Select<>', kind: 2, text: 'Select', sig: 'IEnumerable<TResult> Enumerable.Select<TSource, TResult>(this IEnumerable<TSource> source, Func<TSource, TResult> selector)' },
  { label: 'List<>', kind: 7, text: 'List', sig: 'class System.Collections.Generic.List<T>' },
  { label: 'Dictionary<>', kind: 7, text: 'Dictionary', sig: 'class System.Collections.Generic.Dictionary<TKey, TValue>' },
  { label: 'StringBuilder', kind: 7, sig: 'class System.Text.StringBuilder' },
  { label: 'Count', kind: 10, sig: 'int MainWindow.Count { get; }' },
  { label: 'counter', kind: 6, sig: '(local variable) int counter' },
];
const OVERRIDES: Array<[string, string, string]> = [
  ['OnStartup', 'StartupEventArgs e', 'void'], ['OnExit', 'ExitEventArgs e', 'void'], ['OnActivated', 'EventArgs e', 'void'], ['OnSessionEnding', 'SessionEndingCancelEventArgs e', 'void'],
];

const wordRange = (line: number, text: string, ch: number): { start: Pos; end: Pos } => {
  let s = ch;
  while (s > 0 && /[\w]/.test(text[s - 1])) s--;
  return { start: { line, character: s }, end: { line, character: ch } };
};

export function complete(docText: string, p: Pos): unknown {
  const lines = docText.split('\n');
  const lineText = lines[p.line];
  const before = lineText.slice(0, p.character);
  const range = wordRange(p.line, lineText, p.character);
  const typed = lineText.slice(range.start.character, p.character);
  const itemDefaults = { editRange: range, commitCharacters: COMMIT, insertTextFormat: 1 };
  if (/\boverride\s+\w*$/.test(before)) {
    return {
      isIncomplete: false,
      itemDefaults,
      items: OVERRIDES.map(([n, a], i) => ({ label: `${n}(${a})`, kind: 2, filterText: n, sortText: `${String(i).padStart(4, '0')}${n}`, textEditText: typed, data: { resultId: 1, n, a } })),
    };
  }
  return {
    isIncomplete: false,
    itemDefaults,
    items: GENERAL.map((s, i) => ({ label: s.label, kind: s.kind, filterText: s.text, sortText: `${String(i).padStart(4, '0')}${s.label}`, ...(s.text ? { textEditText: s.text } : {}), data: { resultId: 1, label: s.label } })),
  };
}

export function resolve(item: Record<string, unknown>, docText: string, docUri: string): unknown {
  const data = item.data as { n?: string; a?: string; label?: string };
  if (data.n) {
    const lines = docText.split('\n');
    const li = lines.findIndex((l) => /\boverride\s+\w*$/.test(l));
    const startCol = lines[li].indexOf('override');
    const endCol = lines[li].length;
    const newText = `protected override void ${data.n}(${data.a})\r\n    {\r\n        base.${data.n}(e);\r\n    }`;
    let startOffset = 0;
    for (let i = 0; i < li; i++) startOffset += lines[i].length + 1;
    startOffset += startCol;
    const caret = startOffset + newText.indexOf('base.') + `base.${data.n}(e);`.length;
    return {
      ...item,
      documentation: md(`void App.${data.n}(${data.a})`),
      command: { title: 'CompleteComplexEditCommand', command: 'roslyn.client.completionComplexEdit', arguments: [{ uri: docUri }, { range: { start: { line: li, character: startCol }, end: { line: li, character: endCol } }, newText }, false, caret] },
    };
  }
  const s = GENERAL.find((g) => g.label === data.label);
  return { ...item, documentation: s?.sig ? md(s.sig, s.extra) : undefined };
}
