import { parseXaml } from '@/features/xaml/parser/parse';
import { buildProject, ROOT, session } from '../project/harness';
import { first, truthy, type Report } from '../checkKit';
import { actionById, availableActions } from '@/features/xaml/x3/refactor/registry';
import { applyChanges, DEFAULT_REF_SETTINGS, type Change, type PickItem, type RefCtx, type RefIO } from '@/features/xaml/x3/refactor/types';
import { detectEol, detectUnit } from '@/features/xaml/x3/refactor/util';

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';

const FILES: Record<string, string> = {
  'App.xaml': `<Application x:Class="WpfDemo.App" ${NS}>\n    <Application.Resources>\n        <SolidColorBrush x:Key="Existing" Color="Gray" />\n    </Application.Resources>\n</Application>\n`,
  'MainWindow.xaml': `<Window x:Class="WpfDemo.MainWindow" ${NS}>\n    <Grid>\n        <TextBox Text="{Binding Username}" />\n    </Grid>\n</Window>\n`,
  'MainWindow.xaml.cs': 'using System.Windows;\n\nnamespace WpfDemo;\n\npublic partial class MainWindow : Window\n{\n    public MainWindow()\n    {\n        InitializeComponent();\n        DataContext = new MainViewModel();\n    }\n}\n',
  'MainViewModel.cs': 'using CommunityToolkit.Mvvm.ComponentModel;\n\nnamespace WpfDemo;\n\npublic partial class MainViewModel : ObservableObject\n{\n    [ObservableProperty]\n    private string _title = "";\n}\n',
};

/** Scripted answers: `pick` chooses the first item whose label starts with `choose` (default: first), `ask` accepts the proposal. */
function scripted(choose = '', answers: Record<string, string> = {}): RefIO {
  return {
    async ask(o) {
      const v = answers[o.label] ?? o.initial;
      const err = o.validate?.(v) ?? null;
      return err ? null : v;
    },
    async pick<T>(_t: string, items: PickItem<T>[]): Promise<T | null> {
      return (items.find((i) => i.label.startsWith(choose)) ?? items[0])?.value ?? null;
    },
  };
}

const errors = (text: string): number => parseXaml(text, 0).diagnostics.filter((d) => d.severity === 'error').length;

export async function refactorChecks(report: Report): Promise<void> {
  const g = 'refactor';
  const project = buildProject(FILES);
  const s = session(project);
  const store = new Map<string, string>(Object.entries(FILES).map(([k, v]) => [`${ROOT}/${k}`, v]));
  const read = async (path: string): Promise<string | undefined> => store.get(path) ?? project.xamlText(path);

  const mk = (rel: string, src: string, settings = DEFAULT_REF_SETTINGS): RefCtx => {
    const i = src.indexOf('|');
    const j = src.lastIndexOf('|');
    const two = j !== i;
    const text = two ? src.slice(0, i) + src.slice(i + 1, j) + src.slice(j + 1) : src.slice(0, i) + src.slice(i + 1);
    const env = s.env(rel, text);
    const path = `${ROOT}/${rel}`;
    return {
      path, text, doc: env.doc, start: i, end: two ? j - 1 : i, eol: detectEol(text), unit: detectUnit(text), settings, project, env,
      readText: read,
      async loadTarget(p) {
        const t = p === path ? text : await read(p);
        return t === undefined ? undefined : { path: p, text: t, doc: parseXaml(t, 0) };
      },
    };
  };
  const run = async (id: string, ctx: RefCtx, io: RefIO = scripted()): Promise<{ out: Record<string, string>; main: string; warnings: string[] } | string> => {
    const a = actionById(id);
    if (!a) return `unknown action ${id}`;
    if (!a.available(ctx)) return `${id} not available`;
    const plan = await a.plan(ctx, io);
    if (!plan) return `${id} produced no plan`;
    const by = new Map<string, Change[]>();
    for (const c of plan.changes) by.set(c.path, [...(by.get(c.path) ?? []), c]);
    const out: Record<string, string> = {};
    for (const [p, list] of by) out[p] = applyChanges(p === ctx.path ? ctx.text : (store.get(p) ?? ''), list);
    return { out, main: out[ctx.path] ?? ctx.text, warnings: plan.warnings ?? [] };
  };
  const t = async (name: string, f: () => Promise<string | null>): Promise<void> => {
    try { report(g, name, await f()); } catch (e) { report(g, name, `threw ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`); }
  };
  const W = (inner: string, attrs = ''): string => `<Window ${NS}${attrs}>\n    <Grid>\n${inner}\n    </Grid>\n</Window>\n`;
  const must = (r: Awaited<ReturnType<typeof run>>): { main: string; out: Record<string, string>; warnings: string[] } | null => (typeof r === 'string' ? null : r);
  const ok = (r: Awaited<ReturnType<typeof run>>, cond: (m: string) => string | null, origErrors = 0): string | null => {
    const m = must(r);
    if (!m) return String(r);
    return first(cond(m.main), truthy(errors(m.main) <= origErrors, `no new syntax errors (got ${errors(m.main)})`));
  };

  await t('wrap with Border moves Grid.Row to the wrapper', async () => ok(await run('xaml.wrapWithBorder', mk('Wrap.xaml', W('        <Button Grid.Row="1" Con|tent="A" />'))), (m) =>
    first(truthy(m.includes('<Border Grid.Row="1">'), 'wrapper has Grid.Row'), truthy(m.includes('            <Button Content="A" />'), 'child re-indented without Grid.Row'), truthy(m.includes('        </Border>'), 'end tag'))));
  await t('wrap contiguous siblings with StackPanel', async () => ok(await run('xaml.wrapWithStackPanel', mk('Wrap2.xaml', W('        |<Button Content="A" />\n        <Button Content="B" />|'))), (m) =>
    first(truthy(/<StackPanel>\n\s+<Button Content="A" \/>\n\s+<Button Content="B" \/>\n\s+<\/StackPanel>/.test(m), 'both children inside'))));
  await t('unwrap undoes wrap', async () => {
    const src = W('        <Button Content="A" />');
    const w = must(await run('xaml.wrapWithViewbox', mk('U.xaml', W('        <But|ton Content="A" />'))));
    if (!w) return 'wrap failed';
    const at = w.main.indexOf('<Viewbox>');
    const u = await run('xaml.unwrap', mk('U.xaml', w.main.slice(0, at + 3) + '|' + w.main.slice(at + 3)));
    return ok(u, (m) => truthy(m === src, `round trip equals the original, got:\n${m}`));
  });
  await t('attribute → property element and back', async () => {
    const r1 = must(await run('xaml.convertAttributeToElement', mk('C.xaml', W('        <Button Cont|ent="{Binding Label}" Width="10" />'))));
    if (!r1) return 'to element failed';
    const e1 = truthy(/<Button Width="10">\n\s+<Button\.Content>\{Binding Label\}<\/Button\.Content>\n\s+<\/Button>/.test(r1.main), `element form, got:\n${r1.main}`);
    const at = r1.main.indexOf('{Binding Label}');
    const r2 = await run('xaml.convertElementToAttribute', mk('C.xaml', r1.main.slice(0, at) + '|' + r1.main.slice(at)));
    return first(e1, ok(r2, (m) => truthy(m.includes('<Button Width="10" Content="{Binding Label}">'), `attribute form, got:\n${m}`)));
  });
  await t('extract color to window resources (xaml root)', async () => ok(await run('xaml.extractResource', mk('E.xaml', W('        <Border Backg|round="#FF3366" />')), scripted('This file')), (m) =>
    first(truthy(m.includes('<Window.Resources>'), 'Window.Resources created'), truthy(m.includes('<SolidColorBrush x:Key="BackgroundBrush" Color="#FF3366" />'), 'brush resource'), truthy(m.includes('Background="{StaticResource BackgroundBrush}"'), 'reference'))));
  await t('extract double adds xmlns:sys', async () => ok(await run('xaml.extractResource', mk('E2.xaml', W('        <TextBlock FontSi|ze="14" />')), scripted('This file')), (m) =>
    first(truthy(m.includes('xmlns:sys="clr-namespace:System;assembly=mscorlib"'), 'xmlns:sys'), truthy(m.includes('<sys:Double x:Key="DefaultFontSize">14</sys:Double>'), 'sys:Double'))));
  await t('extract thickness into App.xaml (existing dictionary)', async () => {
    const r = must(await run('xaml.extractResource', mk('E3.xaml', W('        <Border Mar|gin="8,4" />')), scripted('Application')));
    if (!r) return 'no result';
    const app = r.out[`${ROOT}/App.xaml`];
    return first(truthy(!!app && app.includes('<Thickness x:Key="MarginThickness">8,4</Thickness>'), `App.xaml entry, got: ${app}`), truthy(r.main.includes('Margin="{StaticResource MarginThickness}"'), 'reference'), truthy(errors(app ?? '') === 0, 'App.xaml parses'));
  });
  await t('extract style creates Style + setters and rewrites the element', async () => ok(await run('xaml.extractStyle', mk('S.xaml', W('        <But|ton Background="Red" Margin="4" Content="x" Click="OnClick" />')), scripted('This file')), (m) =>
    first(truthy(m.includes('<Style x:Key="ButtonStyle" TargetType="Button">'), 'style'), truthy(m.includes('<Setter Property="Background" Value="Red" />') && m.includes('<Setter Property="Margin" Value="4" />'), 'setters'), truthy(/<Button Style="\{StaticResource ButtonStyle\}" Content="x" Click="OnClick" \/>/.test(m), 'element rewritten'))));
  await t('xmlns: add missing, remove unused, sort', async () => {
    const add = await run('xaml.addMissingXmlns', mk('X1.xaml', `<Window ${NS} x:Class="WpfDemo.X">\n    <local:Thing />\n    <TextBlock Foreground="{x:Static sys:Foo.Bar}" />\n</Window>\n`.replace('x:Class="WpfDemo.X"', 'x:Class="WpfDemo.X"') + '|'));
    const unused = await run('xaml.removeUnusedXmlns', mk('X2.xaml', `<Window ${NS} xmlns:d="http://schemas.microsoft.com/expression/blend/2008" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:local="clr-namespace:WpfDemo" mc:Ignorable="d">\n    <Grid />\n|</Window>\n`));
    const sorted = await run('xaml.sortXmlns', mk('X3.xaml', `<Window xmlns:zed="clr-namespace:Z" ${NS} xmlns:a="clr-namespace:A">\n|</Window>\n`));
    return first(
      ok(add, (m) => first(truthy(m.includes('xmlns:local="clr-namespace:WpfDemo"'), 'local'), truthy(m.includes('xmlns:sys="clr-namespace:System;assembly=mscorlib"'), 'sys'))),
      ok(unused, (m) => first(truthy(!m.includes('xmlns:d=') && !m.includes('xmlns:mc=') && !m.includes('xmlns:local=') && !m.includes('mc:Ignorable'), `all three removed with Ignorable, got:\n${m}`))),
      ok(sorted, (m) => truthy(m.indexOf('xmlns=') < m.indexOf('xmlns:x=') && m.indexOf('xmlns:x=') < m.indexOf('xmlns:a=') && m.indexOf('xmlns:a=') < m.indexOf('xmlns:zed='), 'default, x, then alphabetical')),
    );
  });
  await t('grid: add missing definitions / insert / normalize', async () => {
    const add = await run('xaml.addMissingGridDefinitions', mk('G1.xaml', W('        <Button Grid.Row="2" Grid.Col|umn="1" />')));
    const ins = await run('xaml.insertGridDefinitions', mk('G2.xaml', `<Window ${NS}>\n    <Gr|id>\n        <Button />\n    </Grid>\n</Window>\n`), scripted('', { 'Rows (count or Auto,*,100…; empty = none)': '3', 'Columns (count or Auto,*,100…; empty = none)': 'Auto,*' }));
    const norm = await run('xaml.normalizeGridLengths', mk('G3.xaml', `<Grid ${NS}>\n    <Grid.RowDefinitions><RowDefinition Height="1*" /><RowDefinition Height="auto" /></Grid.RowDefinitions>|\n</Grid>\n`));
    return first(
      ok(add, (m) => first(truthy((m.match(/<RowDefinition /g) ?? []).length === 3, '3 rows'), truthy((m.match(/<ColumnDefinition /g) ?? []).length === 2, '2 columns'))),
      ok(ins, (m) => first(truthy((m.match(/<RowDefinition /g) ?? []).length === 3, '3 rows'), truthy(m.includes('<ColumnDefinition Width="Auto" />'), 'Auto column'))),
      ok(norm, (m) => truthy(m.includes('Height="*"') && m.includes('Height="Auto"'), 'normalized')),
    );
  });
  await t('generate x:Name proposes a name from Content', async () => ok(await run('xaml.generateName', mk('N.xaml', W('        <But|ton Content="Save" />'))), (m) => truthy(m.includes('<Button x:Name="SaveButton" Content="Save" />'), `name, got:\n${m}`)));
  await t('add d:DataContext from code-behind (adds d, mc, Ignorable)', async () => ok(await run('xaml.addDesignDataContext', mk('MainWindow.xaml', `${FILES['MainWindow.xaml']}|`)), (m) =>
    first(truthy(m.includes('xmlns:d="http://schemas.microsoft.com/expression/blend/2008"'), 'xmlns:d'), truthy(m.includes('mc:Ignorable="d"'), 'Ignorable'), truthy(m.includes('d:DataContext="{d:DesignInstance Type=local:MainViewModel, IsDesignTimeCreatable=False}"'), `d:DataContext, got:\n${m}`))));
  await t('create ViewModel property for unresolved binding (toolkit style)', async () => {
    const r = must(await run('xaml.createViewModelProperty', mk('MainWindow.xaml', FILES['MainWindow.xaml'].replace('{Binding Username}', '{Binding Us|ername}'))));
    if (!r) return 'not available/planned';
    const vm = r.out[`${ROOT}/MainViewModel.cs`] ?? '';
    return first(truthy(vm.includes('[ObservableProperty]\n    private string _username;'), `toolkit field, got:\n${vm}`), truthy(vm.trimEnd().endsWith('}'), 'class still closed'));
  });
  await t('actions are offered only where valid', async () => {
    const ctx = mk('A.xaml', W('        <Button Con|tent="A" />'));
    const ids = availableActions(ctx).map((a) => a.id);
    return first(truthy(ids.includes('xaml.convertAttributeToElement') && ids.includes('xaml.wrapWithGrid') && ids.includes('xaml.generateName'), `expected actions, got ${ids.join(',')}`), truthy(!ids.includes('xaml.extractStyle') && !ids.includes('xaml.convertElementToAttribute'), 'no extract style / element→attribute on a plain Button attribute'));
  });
}
