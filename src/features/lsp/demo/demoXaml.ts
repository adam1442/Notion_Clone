import type { DemoDiag } from './demoAnalysis';

/**
 * Demo-server heuristic for code-behind files (`*.xaml.cs`): reports Roslyn's CS0103 for `InitializeComponent` and for identifiers
 * used like XAML-named elements (`btnSave.Content`) that no indexed file declares. Declarations come from `obj/**\/*.g.i.cs`, which
 * the demo scan includes — so the diagnostics disappear once the (simulated) generated code exists and the server was notified.
 */
const USE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*(Content|Text|IsEnabled|Visibility|Click|Header|IsChecked|ItemsSource|Items|Focus|Background|Foreground)\b/g;
const SKIP = new Set(['this', 'base', 'sender', 'e', 'value', 'args', 'Visibility', 'Brushes', 'Colors', 'MessageBox', 'Application', 'Environment', 'Math', 'String', 'Convert']);

const msg = (id: string): string => `The name '${id}' does not exist in the current context`;

export function generatedNameDiagnostics(text: string, declared: ReadonlySet<string>): DemoDiag[] {
  const out: DemoDiag[] = [];
  const lines = text.split(/\r?\n/);
  const local = (id: string): boolean => new RegExp(`\\b[A-Za-z_][\\w<>\\[\\],.?]*\\s+${id}\\b\\s*(=|;|,|\\)|in\\b)`).test(text);
  lines.forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    const init = /\bInitializeComponent\b/.exec(line);
    if (init && !declared.has('InitializeComponent')) out.push({ range: { start: { line: i, character: init.index }, end: { line: i, character: init.index + 19 } }, severity: 1, code: 'CS0103', message: msg('InitializeComponent'), source: 'demo' });
    for (const m of line.matchAll(USE)) {
      const id = m[1];
      if (SKIP.has(id) || declared.has(id) || local(id)) continue;
      out.push({ range: { start: { line: i, character: m.index ?? 0 }, end: { line: i, character: (m.index ?? 0) + id.length } }, severity: 1, code: 'CS0103', message: msg(id), source: 'demo' });
    }
  });
  return out;
}
