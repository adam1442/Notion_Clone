// Usage: node scripts/run-ts-check.mjs scripts/perf-wpf-budget.ts   — headless WPF perf budgets (W5 WP-E). Exit 1 when a budget is exceeded.
import { makeService } from '../tests/checks/xaml/selfChecksService';
import { parseCs } from '@/features/xaml/project/csindex/parser';
import { CsIndex } from '@/features/xaml/project/csindex/csIndex';
import { caret } from '../tests/checks/xaml/checkKit';

const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
function xamlOfLines(lines: number): string {
  const rows: string[] = [`<Window xmlns="${P}" xmlns:x="${X}">`, '  <Grid>'];
  let i = 0;
  while (rows.length < lines - 2) {
    rows.push('    <StackPanel Orientation="Vertical" Margin="4,2">', `      <TextBlock Text="Item ${i}" FontSize="14" Foreground="#333"/>`, `      <Button Content="Go ${i}" Click="OnGo" Padding="6,3" Grid.Row="${i % 5}"/>`, `      <ListBox ItemsSource="{Binding Items${i % 7}}" Height="80"/>`, '    </StackPanel>');
    i++;
  }
  rows.push('  </Grid>', '</Window>');
  return rows.join('\n');
}
const pct = (xs: number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const rows: string[] = [];
let failed = 0;
const budget = (name: string, value: number, max: number, unit = 'ms'): void => {
  const bad = value > max;
  if (bad) failed++;
  rows.push(`${bad ? 'FAIL' : 'ok  '} ${name.padEnd(52)} ${value.toFixed(1).padStart(8)} ${unit}  (budget ${max})`);
};
const gc = (globalThis as { gc?: () => void }).gc;
const svc = makeService();
const heap0 = process.memoryUsage().heapUsed;
for (const n of [500, 2000, 10000]) {
  const text = xamlOfLines(n);
  const diag: number[] = [];
  const comp: number[] = [];
  const cold: number[] = [];
  const at = text.indexOf('<Button Content') + '<Button '.length;
  for (let r = 0; r < (n >= 10000 ? 5 : 15); r++) {
    const t0 = performance.now();
    const doc = svc.parse(`${text}\n<!--${r}-->`, r + 1);
    const t1 = performance.now();
    svc.diagnose(doc);
    diag.push(performance.now() - t1);
    cold.push(performance.now() - t0);
    const t2 = performance.now();
    svc.complete(doc, at);
    comp.push(performance.now() - t2);
  }
  budget(`parse+diagnostics @${n} lines (P95)`, pct(cold, 0.95), n <= 2000 ? 150 : 900);
  budget(`diagnostics only @${n} lines (P95)`, pct(diag, 0.95), n <= 2000 ? 100 : 700);
  budget(`completion @${n} lines (P95, parsed doc cached)`, pct(comp, 0.95), n <= 2000 ? 30 : 120);
}
// completion with a fresh parse each time (worst case: first keystroke after an edit) @2000
{
  const text = xamlOfLines(2000);
  const { offset } = caret(`${text.slice(0, text.indexOf('<Button Content') + 8)}|${text.slice(text.indexOf('<Button Content') + 8)}`);
  const xs: number[] = [];
  for (let r = 0; r < 65; r++) {
    const t0 = performance.now();
    svc.complete(svc.parse(`${text}\n<!--c${r}-->`, 1000 + r), offset);
    if (r >= 5) xs.push(performance.now() - t0); // 5 warm-up rounds (JIT)
  }
  budget('parse+complete @2000 lines (P95)', pct(xs, 0.95), 30);
}
// C# index of 1000 synthetic view-model files
{
  const files: string[] = [];
  for (let i = 0; i < 1000; i++) {
    files.push(`using System;\nnamespace App.Vm${i % 20};\n/// <summary>VM ${i}</summary>\npublic partial class Vm${i} : ObservableObject\n{\n${Array.from({ length: 12 }, (_, k) => `    [ObservableProperty] private string _p${k};\n    public int Prop${k} { get; set; }\n    public void Do${k}(int a, string b) { var s = "}{"; if (a > 0) { Console.WriteLine(s); } }`).join('\n')}\n    public static class Ext${i} { extension(string s) { public int L${i} => s.Length; } }\n}\n`);
  }
  const t0 = performance.now();
  const c0 = process.cpuUsage();
  const idx = new CsIndex();
  files.forEach((f, i) => idx.setFile(`/p/Vm${i}.cs`, f, '1'));
  void idx.stats();
  const cpu = process.cpuUsage(c0);
  budget('C# index build, 1000 files (wall)', performance.now() - t0, 4000);
  budget('C# index build, 1000 files (CPU user+sys)', (cpu.user + cpu.system) / 1000, 4000);
  // parse speed: 5000-line file
  const big = Array.from({ length: 5000 / 6 }, (_, k) => `public class C${k}\n{\n    public int A { get; set; }\n    public void M(int x) { if (x > 1) { x++; } }\n    public string B => "x";\n}`).join('\n');
  const xs: number[] = [];
  for (let r = 0; r < 20; r++) {
    const a = performance.now();
    parseCs('big.cs', big, String(r));
    xs.push(performance.now() - a);
  }
  rows.push(`info ${'C# parse of a 5 000-line file (median)'.padEnd(52)} ${pct(xs, 0.5).toFixed(1).padStart(8)} ms  (informational; W5 changed < 10 % vs W4)`);
}
gc?.();
const heapDelta = (process.memoryUsage().heapUsed - heap0) / 1048576;
rows.push(`info ${'heap delta after all runs (no forced GC unless --expose-gc)'.padEnd(52)} ${heapDelta.toFixed(1).padStart(8)} MB`);
console.log(rows.join('\n'));
console.log(failed ? `\n${failed} budget(s) exceeded` : '\nall perf budgets met');
process.exit(failed ? 1 : 0);
