// W5 WP-B (project-aware): unused resources, "Create command", Click → Command, C# 14/15 view models do not cause false binding diagnostics.
import { buildProject, session, ROOT } from '../tests/checks/xaml/project/harness';
import { DEFAULT_PROJECT_SETTINGS } from '@/features/xaml/project/core/project';
import { unusedResourcesIn } from '@/features/xaml/inspections/unusedResources';
import { actionById } from '@/features/xaml/x3/refactor/registry';
import { applyChanges, DEFAULT_REF_SETTINGS, type RefCtx, type RefIO } from '@/features/xaml/x3/refactor/types';
import { projectDiagnose } from '@/features/xaml/project/providers/diagnostics';
import { all, eq, finish, ok, results, t } from './w5-kit';

const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const NS = `xmlns="${P}" xmlns:x="${X}" xmlns:vm="clr-namespace:WpfDemo.ViewModels"`;
const VM_TOOLKIT = `using CommunityToolkit.Mvvm.ComponentModel;\nnamespace WpfDemo.ViewModels;\npublic partial class MainViewModel : ObservableObject\n{\n    [ObservableProperty] private string _title = "";\n}\n`;
const files = (xaml: string, extra: Record<string, string> = {}): Record<string, string> => ({ 'MainWindow.xaml': xaml, 'ViewModels/MainViewModel.cs': VM_TOOLKIT, ...extra });
const pending: Promise<void>[] = [];

// ---- unused resources
const DICT = `<ResourceDictionary ${NS}>\n    <SolidColorBrush x:Key="Used" Color="Red"/>\n    <SolidColorBrush x:Key="Dead" Color="Blue"/>\n    <SolidColorBrush x:Key="FromCode" Color="Green"/>\n    <SolidColorBrush x:Key="Dynamic" Color="Gray"/>\n    <Style TargetType="Button"/>\n</ResourceDictionary>\n`;
const WIN = `<Window ${NS}>\n    <Grid Background="{StaticResource Used}">\n        <Border Background="{DynamicResource Dynamic}"/>\n    </Grid>\n</Window>\n`;
const CODE = 'namespace WpfDemo;\npublic partial class MainWindow : System.Windows.Window { void M() { var b = FindResource("FromCode"); } }\n';
const proj = buildProject(files(WIN, { 'Themes/Colors.xaml': DICT, 'MainWindow.xaml.cs': CODE }));
const on = { ...DEFAULT_PROJECT_SETTINGS, unusedResources: 'hint' as const };
const dictEnv = (): ReturnType<ReturnType<typeof session>['env']> => ({ ...session(proj).env('Themes/Colors.xaml'), settings: on });
t('unused', 'dead key reported, used/dynamic/FindResource/implicit ones are not', () => eq(unusedResourcesIn(dictEnv()).map((u) => u.key), ['Dead']));
t('unused', 'off when the setting is off (default)', () => eq(unusedResourcesIn({ ...dictEnv(), settings: DEFAULT_PROJECT_SETTINGS }).length, 0));
t('unused', 'off while the project is not ready', () => { proj.ready = false; const n = unusedResourcesIn(dictEnv()).length; proj.ready = true; return eq(n, 0); });
t('unused', 'a new reference in another file makes it used', () => {
  const p2 = buildProject(files(WIN.replace('Used}', 'Used}" Tag="{StaticResource Dead}'), { 'Themes/Colors.xaml': DICT, 'MainWindow.xaml.cs': CODE }));
  return eq(unusedResourcesIn({ ...session(p2).env('Themes/Colors.xaml'), settings: on }).length, 0);
});
t('unused', 'Resources["K"] string in C# counts as use', () => {
  const p2 = buildProject(files(WIN, { 'Themes/Colors.xaml': DICT, 'MainWindow.xaml.cs': CODE.replace('FindResource("FromCode")', 'Resources["Dead"]') }));
  return eq(unusedResourcesIn({ ...session(p2).env('Themes/Colors.xaml'), settings: on }).map((u) => u.key), ['FromCode']);
});
t('unused', 'marker through projectDiagnose carries code xaml.unusedResource', () => eq(projectDiagnose(dictEnv(), []).filter((d) => d.code === 'xaml.unusedResource').map((d) => d.severity), ['hint']));
t('unused', 'implicit styles are never reported', () => eq(unusedResourcesIn(dictEnv()).some((u) => u.entry.implicit), false));

// ---- fixes with a real project context
const io: RefIO = { ask: async (o) => o.initial, pick: async (_t, items) => items[0].value };
const csText = (map: Record<string, string>) => async (path: string): Promise<string | undefined> => map[path.replace(`${ROOT}/`, '')];
async function runProj(id: string, rel: string, xamlWithCaret: string, cs: Record<string, string>, p = buildProject({})): Promise<{ xaml: string; cs: Record<string, string> } | null> {
  const i = xamlWithCaret.indexOf('|');
  const text = xamlWithCaret.slice(0, i) + xamlWithCaret.slice(i + 1);
  const pr = buildProject(files(text, cs));
  void p;
  const s = session(pr);
  const env = s.env(rel, text);
  const ctx: RefCtx = { path: `${ROOT}/${rel}`, text, doc: env.doc, start: i, end: i, eol: '\n', unit: '    ', settings: DEFAULT_REF_SETTINGS, project: pr, env, readText: csText({ 'ViewModels/MainViewModel.cs': VM_TOOLKIT, ...cs }) };
  const a = actionById(id)!;
  if (!a.available(ctx)) return null;
  const plan = await a.plan(ctx, io);
  if (!plan) return null;
  const by = (path: string): { start: number; end: number; text: string }[] => plan.changes.filter((c) => c.path === path);
  const out: Record<string, string> = {};
  for (const c of plan.changes) if (c.path.endsWith('.cs')) out[c.path.replace(`${ROOT}/`, '')] = applyChanges(csText === undefined ? '' : (c.path.endsWith('MainViewModel.cs') ? VM_TOOLKIT : ''), by(c.path));
  return { xaml: applyChanges(text, by(`${ROOT}/${rel}`)), cs: out };
}
const WIN_VM = (inner: string): string => `<Window ${NS}>\n    <Window.DataContext><vm:MainViewModel/></Window.DataContext>\n    ${inner}\n</Window>\n`;
pending.push(runProj('xaml.createViewModelCommand', 'MainWindow.xaml', WIN_VM('<Button Command="{Binding Sa|veCommand}"/>'), {}).then((r) => results.push({ g: 'vmfix', n: 'Create command: [RelayCommand] method in a partial toolkit VM', err: all(ok(r, 'plan'), eq(/\[RelayCommand\]\s+private void Save\(\)/.test(r?.cs['ViewModels/MainViewModel.cs'] ?? ''), true, 'RelayCommand method')) })));
pending.push(runProj('xaml.createViewModelProperty', 'MainWindow.xaml', WIN_VM('<Button Command="{Binding Sa|veCommand}"/>'), {}).then((r) => results.push({ g: 'vmfix', n: 'Create property is NOT offered for Command=', err: eq(r, null) })));
pending.push(runProj('xaml.createViewModelProperty', 'MainWindow.xaml', WIN_VM('<TextBox Text="{Binding Na|me}"/>'), {}).then((r) => results.push({ g: 'vmfix', n: 'Create property still works for Text=', err: ok(/\[ObservableProperty\]\s+private string _name;/.test(r?.cs['ViewModels/MainViewModel.cs'] ?? ''), '[ObservableProperty] _name') })));
pending.push(runProj('xaml.convertClickToCommand', 'MainWindow.xaml', WIN_VM('<Button Content="Go" Click="OnRefresh|_Click"/>'), {}).then((r) => results.push({ g: 'vmfix', n: 'Click → Command rewrites the attribute and adds [RelayCommand] Refresh()', err: all(ok(r, 'plan'), ok(r?.xaml.includes('Command="{Binding RefreshCommand}"') && !r.xaml.includes('Click='), 'xaml'), ok(/\[RelayCommand\]\s+private void Refresh\(\)/.test(r?.cs['ViewModels/MainViewModel.cs'] ?? ''), 'cs')) })));

// ---- C# 14/15 view models: no false binding diagnostics
const VM15 = `namespace WpfDemo.ViewModels;\npublic closed class Base : CommunityToolkit.Mvvm.ComponentModel.ObservableObject {}\npublic union Pet(Cat, Dog);\npublic sealed partial class Vm15 : Base\n{\n    public string Name { get => field; set => SetProperty(ref field, value); }\n    public Pet Current { get; set; }\n    public System.Collections.ObjectModel.ObservableCollection<string> Items { get; } = [with(capacity: 4), "a"];\n    public partial Vm15();\n    public partial event System.EventHandler Changed;\n    [CommunityToolkit.Mvvm.Input.RelayCommand] private void Save() { outer: foreach (var x in Items) { if (x is null) break outer; } }\n}\npublic static class Ext { extension(Vm15 v) { public string Caption => "c"; } }\n`;
t('csharp15', 'bindings to C# 14/15 members raise no wpf.* binding/resource warnings', () => {
  const x = `<Window ${NS}>\n    <Window.DataContext><vm:Vm15/></Window.DataContext>\n    <StackPanel>\n        <TextBox Text="{Binding Name}"/>\n        <TextBlock Text="{Binding Current.Value}"/>\n        <TextBlock Text="{Binding Caption}"/>\n        <ListBox ItemsSource="{Binding Items}"/>\n        <Button Command="{Binding SaveCommand}"/>\n    </StackPanel>\n</Window>\n`;
  const pr = buildProject({ 'MainWindow.xaml': x, 'ViewModels/Vm15.cs': VM15 });
  const s = session(pr);
  const env = s.env('MainWindow.xaml', x);
  const bad = projectDiagnose(env, []).filter((d) => d.code.startsWith('wpf.') && /binding|path|property/i.test(`${d.code} ${d.message}`));
  return bad.length ? bad.map((d) => `${d.code}: ${d.message}`).join(' | ') : null;
});
t('csharp15', 'a typo in the same view model IS still reported (the check is not vacuous)', () => {
  const x = `<Window ${NS}>\n    <Window.DataContext><vm:Vm15/></Window.DataContext>\n    <TextBox Text="{Binding Nmae}"/>\n</Window>\n`;
  const pr = buildProject({ 'MainWindow.xaml': x, 'ViewModels/Vm15.cs': VM15 });
  const env = session(pr).env('MainWindow.xaml', x);
  return ok(projectDiagnose(env, []).some((d) => /Nmae/.test(d.message)), 'diagnostic for Nmae');
});
await Promise.all(pending);
finish('W5 project inspections / C# 15 view models');
