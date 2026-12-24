// Usage: node scripts/run-ts-check.mjs scripts/xaml-w2-probe.ts   — prints the W2 before/after probe table (HANDOFF-W2.md).
import { makeService } from '../tests/checks/xaml/selfChecksService';
import { caret } from '../tests/checks/xaml/checkKit';

const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const win = (body: string, extra = ''): string => `<Window xmlns="${P}" xmlns:x="${X}"${extra}>\n${body}`;
const svc = makeService();
const run = (src: string, extra = ''): { label: string; detail?: string; sortText: string }[] => {
  const { text, offset } = caret(win(src, extra));
  return svc.complete(svc.parse(text, 1), offset);
};
const rows: [string, string | number][] = [];
const a = run('<StackPanel><Button |');
rows.push(['StackPanel>Button attrs: total', a.length]);
rows.push(['  attached (Owner.Prop) offered', a.filter((e) => /^[A-Z]\w+\.\w+$/.test(e.label)).length]);
rows.push(['  has Grid.Row / DockPanel.Dock / Canvas.Left', ['Grid.Row', 'DockPanel.Dock', 'Canvas.Left'].map((l) => a.some((e) => e.label === l)).join('/')]);
const g = run('<Grid |');
rows.push(['Grid attrs: total', g.length]);
rows.push(['  ColumnDefinitions / RowDefinitions offered', `${g.some((e) => e.label === 'ColumnDefinitions')}/${g.some((e) => e.label === 'RowDefinitions')}`]);
rows.push(['  d:DataContext offered (prefix declared, nothing typed)', run('<Grid |', ' xmlns:d="http://schemas.microsoft.com/expression/blend/2008"').some((e) => e.label === 'd:DataContext') ? 'yes' : 'no']);
rows.push(['Grid ColumnDefinitions="|" values', run('<Grid ColumnDefinitions="|"').map((e) => e.label).slice(0, 6).join(' ')]);
const t = run('<Window.Resources><Style TargetType="Button"><Style.Triggers><Trigger Property="|"');
rows.push(['Trigger Property list: total', t.length]);
rows.push(['  has IsMouseOver / IsPressed', `${t.some((e) => e.label === 'IsMouseOver')}/${t.some((e) => e.label === 'IsPressed')}`]);
const w = run('<Window.|');
rows.push(['<Window.| total', w.length]);
rows.push(['  Window.Resources / TaskbarItemInfo offered', `${w.some((e) => e.label === 'Window.Resources')}/${w.some((e) => e.label === 'Window.TaskbarItemInfo')}`]);
rows.push(['  global types leaked (Button)', w.some((e) => e.label === 'Button') ? 'yes' : 'no']);
{
  const { text, offset } = caret(`<Window xmlns="${P}" xmlns:x="${X}" |`);
  rows.push(['Window ThemeMode offered', svc.complete(svc.parse(text, 1), offset).some((e) => e.label === 'ThemeMode') ? 'yes' : 'no']);
}
{
  const dd = run('<Grid |', ' xmlns:d="http://schemas.microsoft.com/expression/blend/2008"');
  rows.push(['  d:Background / d:Visibility offered', `${dd.some((e) => e.label === 'd:Background')}/${dd.some((e) => e.label === 'd:Visibility')}`]);
}
{
  const d = svc.diagnose(svc.parse(win('<Grid ColumnDefinitions="*,*"><Button Grid.Column="5"/></Grid>'), 1));
  rows.push(['Grid.Column=5 with ColumnDefinitions="*,*" → xaml.gridIndex', d.some((x) => x.code === 'xaml.gridIndex') ? 'reported' : 'NOT reported']);
}
{
  const { text, offset } = caret(win('<Grid ColumnDefinitions="*,*"><Button Grid.Column="|"/></Grid>'));
  rows.push(['Grid.Column="|" values', svc.complete(svc.parse(text, 1), offset).map((e) => e.label).slice(0, 4).join(',') || '(none)']);
}
for (const [k, v] of rows) console.log(`${k.padEnd(62)} ${v}`);
