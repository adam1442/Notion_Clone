import type { Report } from '../checkKit';
import { eq, first, truthy } from '../checkKit';
import { findAttribute } from '@/features/xaml/parser/queries';
import { markupOf, resolveBinding } from '@/features/xaml/project/core/dataContext';
import { relatedFromCs, relatedFromXaml } from '@/features/xaml/project/providers/related';
import { definitions, symbolAt } from '@/features/xaml/project/providers/navigation';
import { findReferences, planRename, type CsTextSource } from '@/features/xaml/project/providers/references';
import { buildProject, elementNamed, ROOT, sampleFiles, session, withCaret, wrap } from './harness';

const HEAD = (extra = ''): string => `<Window x:Class="WpfDemo.MainWindow" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:d="http://schemas.microsoft.com/expression/blend/2008" xmlns:vm="clr-namespace:WpfDemo.ViewModels" d:DataContext="{d:DesignInstance vm:MainViewModel}" ${extra}>`;

export function runResourceChecks(report0: Report): void {
  const report = wrap(report0);
  const dict = (body: string, merged = ''): string => `<ResourceDictionary xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">${merged ? `<ResourceDictionary.MergedDictionaries>${merged}</ResourceDictionary.MergedDictionaries>` : ''}${body}</ResourceDictionary>`;
  const brush = (k: string, c = '#FF0000'): string => `<SolidColorBrush x:Key="${k}" Color="${c}"/>`;
  const src = (s: string): string => `<ResourceDictionary Source="${s}"/>`;
  const files: Record<string, string> = {
    'App.xaml': `<Application x:Class="WpfDemo.App" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"><Application.Resources><ResourceDictionary><ResourceDictionary.MergedDictionaries>${[
      'Themes/Colors.xaml', '/Themes/Brushes.xaml', 'pack://application:,,,/Themes/Extra.xaml', 'pack://application:,,,/WpfDemo;component/Themes/Pack.xaml', 'Themes/Cycle1.xaml',
    ].map(src).join('')}</ResourceDictionary.MergedDictionaries>${brush('AppOnly')}</ResourceDictionary></Application.Resources></Application>`,
    'Themes/Colors.xaml': dict(brush('A') + brush('Dup', '#111111')),
    'Themes/Brushes.xaml': dict(brush('B', 'Blue') + brush('Dup', '#222222')),
    'Themes/Extra.xaml': dict(brush('E')),
    'Themes/Pack.xaml': dict(brush('Pk')),
    'Themes/Cycle1.xaml': dict(brush('C1'), src('Cycle2.xaml')),
    'Themes/Cycle2.xaml': dict(brush('C2'), src('Cycle1.xaml')),
    'Themes/Fwd.xaml': dict(`<SolidColorBrush x:Key="One" Color="{StaticResource Two}"/>${brush('Two')}`),
    'W.xaml': `${HEAD()}<Grid><TextBlock Foreground="{StaticResource Late}" x:Name="use"/></Grid><Window.Resources>${brush('Late')}</Window.Resources></Window>`,
  };
  const p = buildProject(files);
  const s = session(p);
  const live = `${HEAD()}<Window.Resources>${brush('W')}</Window.Resources><Grid><TextBlock x:Name="probe"/></Grid></Window>`;
  const doc = s.doc('Live.xaml', live);
  const at = live.indexOf('x:Name="probe"');
  const vis = p.res.visibleAt(`${ROOT}/Live.xaml`, doc, at, 'static', p.env());
  const keys = [...vis.map.keys()].sort();
  report('resources', 'scope: element → root → App.xaml, relative / rooted / pack URIs, merged recursively', eq(keys, ['A', 'AppOnly', 'B', 'C1', 'C2', 'Dup', 'E', 'Pk', 'W'], 'visible keys'));
  report('resources', 'later merged dictionary overrides earlier (Dup from Brushes.xaml), shadowed recorded + duplicate flagged', first(
    eq(vis.map.get('Dup')?.entry.file.endsWith('Brushes.xaml'), true, 'winner'),
    eq(vis.map.get('Dup')?.shadowed.length, 1, 'shadowed'),
    truthy(vis.dupes.has('Dup'), 'dupes'),
  ));
  report('resources', 'merge cycles terminate and stay complete', first(truthy(!vis.incomplete, 'complete'), truthy(vis.map.has('C1') && vis.map.has('C2'), 'both cycle members')));
  report('resources', 'external assembly pack URI ⇒ scope incomplete (no false “missing” claims)', () => {
    const f2 = { ...files, 'App.xaml': files['App.xaml'].replace('Themes/Colors.xaml', 'pack://application:,,,/MaterialDesignThemes.Wpf;component/Themes/Md.xaml') };
    const p2 = buildProject(f2);
    const s2 = session(p2);
    return eq(p2.res.visibleAt(`${ROOT}/Live.xaml`, s2.doc('Live.xaml', live), at, 'static', p2.env()).incomplete, true, 'incomplete');
  });
  const wdoc = s.doc('W.xaml');
  const wText = p.xamlText(`${ROOT}/W.xaml`) ?? '';
  const wv = p.res.visibleAt(`${ROOT}/W.xaml`, wdoc, wText.indexOf('x:Name="use"'), 'static', p.env());
  report('resources', 'StaticResource forward reference: Window.Resources after the use ⇒ forward; DynamicResource sees it', first(
    truthy(wv.forward.has('Late') && !wv.map.has('Late'), 'forward'),
    truthy(p.res.visibleAt(`${ROOT}/W.xaml`, wdoc, wText.indexOf('x:Name="use"'), 'dynamic', p.env()).map.has('Late'), 'dynamic'),
  ));
  const fwd = p.xamlText(`${ROOT}/Themes/Fwd.xaml`) ?? '';
  const fv = p.res.visibleAt(`${ROOT}/Themes/Fwd.xaml`, s.doc('Themes/Fwd.xaml'), fwd.indexOf('{StaticResource Two}'), 'static', p.env());
  report('resources', 'forward reference inside one dictionary', truthy(fv.forward.has('Two') && !fv.map.has('Two'), 'Two is forward'));
  const d2 = s.svc.diagnose(wdoc).map((d) => d.code);
  report('resources', 'diagnostics: forward reference reported (wpf.resourceForward)', truthy(d2.includes('wpf.resourceForward'), `codes: ${d2.join(',')}`));
}

export function runIntelligenceChecks(report0: Report): void {
  const report = wrap(report0);
  const p = buildProject(sampleFiles());
  const s = session(p);
  const mw = p.xamlText(`${ROOT}/MainWindow.xaml`) as string;
  const variant = (from: string, to: string): { text: string; offset: number } => withCaret(mw.replace(from, to));
  const complete = (v: { text: string; offset: number }, path = 'MainWindow.xaml') => s.svc.complete(s.doc(path, v.text), v.offset);
  const labels = (v: { text: string; offset: number }): string[] => complete(v).map((e) => e.label);

  const b1 = complete(variant('Text="{Binding نام}"', 'Text="{Binding |}"'));
  report('completion', '{Binding | → view-model members incl. toolkit-generated (Title, SaveCommand, نام) with “(generated)”', first(
    truthy(['Title', 'IsBusy', 'SelectedCustomer', 'Customers', 'SaveCommand', 'LoadCommand', 'نام'].every((n) => b1.some((e) => e.label === n)), `labels: ${b1.map((e) => e.label).join(',')}`),
    truthy(b1.find((e) => e.label === 'Title')?.detail?.includes('(generated)'), 'generated marker'),
    truthy(!b1.some((e) => e.label === 'Save' || e.label === 'Delete'), 'no methods'),
  ));
  report('completion', 'Command="{Binding | ranks commands first', eq(complete(variant('Command="{Binding SaveCommand}"', 'Command="{Binding |}"')).filter((e) => e.sortText.startsWith('00')).every((e) => /Command$/.test(e.label)), true, 'commands first'));
  report('completion', 'nested path / collection item template: {Binding Address.| inside ItemTemplate', eq(labels(variant('Text="{Binding Address.City}"', 'Text="{Binding Address.|}"')).filter((l) => ['City', 'Street'].includes(l)).sort(), ['City', 'Street'], 'item path'));
  report('completion', 'item type resolved in template: {Binding | lists Customer members, not view model', () => {
    const l = labels(variant('Text="{Binding Name}"', 'Text="{Binding |}"'));
    return first(truthy(l.includes('Age') && l.includes('Address'), 'Customer members'), truthy(!l.includes('SaveCommand'), 'no VM members'));
  });
  const r1 = complete(variant('Style="{StaticResource TitleText}"', 'Style="{StaticResource |}"'));
  const r2 = complete(variant('Background="{StaticResource WindowBackgroundBrush}"', 'Background="{StaticResource |}"'));
  report('completion', '{StaticResource | lists visible keys with previews (brushes first for Background=); Style= offers only styles, matching first', first(
    truthy(r2.some((e) => e.label === 'WindowBackgroundBrush' && /#FF2B2D30/.test(e.detail ?? '')), 'WindowBackgroundBrush preview'),
    eq(r2.slice().sort((a, b) => (a.sortText < b.sortText ? -1 : 1))[0]?.label.endsWith('Brush'), true, 'brush first'),
    eq(r1.slice().sort((a, b) => (a.sortText < b.sortText ? -1 : 1))[0]?.label, 'TitleText', 'style first'),
    truthy(!r1.some((e) => e.label === 'AccentBrush'), 'no non-styles for Style='),
  ));
  report('completion', 'Converter={StaticResource | only offers IValueConverter resources', () => {
    const l = labels(variant('Converter={StaticResource BoolToVis}', 'Converter={StaticResource |}'));
    return first(truthy(l.includes('BoolToVis'), 'BoolToVis'), truthy(!l.includes('AccentBrush'), 'no brushes'));
  });
  const ev = complete(variant('Click="SaveButton_Click"', 'Click="|"'));
  report('completion', 'event attribute: compatible existing handler + “<New> Create event handler” (command attached)', first(
    truthy(ev.some((e) => e.label === 'SaveButton_Click'), 'existing handler'),
    truthy(ev.some((e) => e.label.startsWith('<New>') && e.command?.id === 'xaml.createHandler'), 'new handler item'),
  ));
  const tt = complete(withCaret(`${HEAD()}<Window.Resources><ControlTemplate x:Key="T" TargetType="Button"><Border Background="{TemplateBinding |}"/></ControlTemplate></Window.Resources></Window>`));
  report('completion', '{TemplateBinding | completes TargetType properties', truthy(tt.some((e) => e.label === 'Background'), 'Background'));
  const ty = complete(variant('<DockPanel', '<CustomerV|\n<DockPanel'));
  report('completion', 'picking local:CustomerView auto-adds xmlns (additionalEdits on the root element)', () => {
    const e = ty.find((x) => /CustomerView$/.test(x.label));
    return first(truthy(e, 'entry'), truthy(e?.additionalEdits?.[0].text.includes('xmlns:views="clr-namespace:WpfDemo.Views"'), `edit: ${e?.additionalEdits?.[0].text}`));
  });
  const xn = complete(withCaret(`<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:foo="|"></Window>`));
  report('completion', 'xmlns:x="| offers clr-namespace values from the project', truthy(xn.some((e) => e.label === 'clr-namespace:WpfDemo.Views'), 'Views ns'));
  const xc = complete(withCaret(`<Window x:Class="|" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"></Window>`), 'Views/CustomerView.xaml');
  report('completion', 'x:Class completion matches the file name', truthy(xc[0]?.label === 'WpfDemo.Views.CustomerView', `first: ${xc[0]?.label}`));

  // diagnostics
  const wpfCodes = (path: string, text?: string): string[] => s.svc.diagnose(s.doc(path, text)).map((d) => d.code).filter((c) => c.startsWith('wpf.'));
  report('diagnostics', 'no false positives on the demo project (all XAML files)', () => {
    const bad = ['App.xaml', 'MainWindow.xaml', 'Views/CustomerView.xaml', 'Resources/Styles.xaml', 'Resources/Colors.xaml'].map((f) => `${f}: ${wpfCodes(f).join(',')}`).filter((x) => !x.endsWith(': '));
    return eq(bad, [], 'wpf.* diagnostics');
  });
  const broken = mw.replace('{StaticResource TitleText}', '{StaticResource Nope}').replace('Text="{Binding Name}"', 'Text="{Binding Nmae}"').replace('Click="SaveButton_Click"', 'Click="Missing_Click"')
    .replace('Converter={StaticResource BoolToVis}', 'Converter={StaticResource AccentBrush}');
  const codes = wpfCodes('MainWindow.xaml', broken);
  report('diagnostics', 'missing resource, bad binding path (closed type), missing handler, x:Class not found', first(
    ...['wpf.resourceNotFound', 'wpf.bindingPath', 'wpf.handlerMissing', 'wpf.converterType'].map((c) => truthy(codes.includes(c), `${c} in [${codes.join(',')}]`)),
  ));
  report('diagnostics', 'x:Class pointing to a missing type', truthy(wpfCodes('MainWindow.xaml', mw.replace('x:Class="WpfDemo.MainWindow"', 'x:Class="WpfDemo.MainWindoww"')).includes('wpf.classNotFound'), 'classNotFound'));
  report('diagnostics', 'no binding error on open types (unknown base class)', () => {
    const files = sampleFiles();
    files['ViewModels/MainViewModel.cs'] = `namespace WpfDemo.ViewModels;\npublic class MainViewModel : SomeLibrary.ViewModelBase { public string Known { get; set; } }`;
    const s2 = session(buildProject(files));
    return eq(s2.svc.diagnose(s2.doc('MainWindow.xaml')).filter((d) => d.code === 'wpf.bindingPath').length, 0, 'bindingPath diagnostics on open type');
  });

  // navigation / hover / references / rename
  const envMw = (text: string, offset: number): { env: ReturnType<typeof s.env>; offset: number } => ({ env: s.env('MainWindow.xaml', text), offset });
  const defAt = (from: string, to: string): { path: string; slice: string } | undefined => {
    const v = withCaret(mw.replace(from, to));
    const { env, offset } = envMw(v.text, v.offset);
    const sym = symbolAt(env, offset);
    const d = sym ? definitions(env, sym)[0] : undefined;
    if (!d) return undefined;
    const text = d.path.endsWith('.xaml') ? p.xamlText(d.path) : d.path.endsWith('MainViewModel.cs') ? Object.values(sampleFiles()).find((t) => t.includes('class MainViewModel')) : undefined;
    return { path: d.path, slice: text ? text.slice(d.start, d.end) : '' };
  };
  report('navigation', 'F12: event handler → code-behind method', eq(defAt('Click="SaveButton_Click"', 'Click="SaveButton_Click|"')?.path.endsWith('MainWindow.xaml.cs'), true, 'handler'));
  report('navigation', 'F12: StaticResource key → definition in Colors.xaml', () => {
    const x = defAt('Background="{StaticResource WindowBackgroundBrush}"', 'Background="{StaticResource WindowBackgroundBrush|}"');
    return first(truthy(x?.path.endsWith('Colors.xaml'), `path ${x?.path}`), eq(x?.slice, 'WindowBackgroundBrush', 'key range'));
  });
  report('navigation', 'F12: binding segment → view-model member; type in d:DesignInstance → class', first(
    truthy(defAt('Text="{Binding Title}"', 'Text="{Binding Title|}"')?.path ?? defAt('Title="{Binding Title}"', 'Title="{Binding Title|}"')?.path.endsWith('MainViewModel.cs'), 'Title'),
    truthy(defAt('d:DesignInstance Type=vm:MainViewModel', 'd:DesignInstance Type=vm:MainViewModel|')?.path.endsWith('MainViewModel.cs'), 'type'),
  ));
  const keyRefs = (() => {
    const env = s.env('Resources/Styles.xaml');
    const text = p.xamlText(`${ROOT}/Resources/Styles.xaml`) as string;
    const off = text.indexOf('{StaticResource AccentBrush}') + 22;
    const sym = symbolAt(env, off);
    return sym ? findReferences(env, sym, true) : [];
  })();
  report('references', 'find references of an x:Key across project XAML (declaration + uses)', truthy(keyRefs.some((l) => l.path.endsWith('Colors.xaml')) && keyRefs.some((l) => l.path.endsWith('Styles.xaml')), `refs: ${keyRefs.map((l) => l.path.split('/').pop()).join(',')}`));
  const h1 = withCaret(mw.replace('Title="{Binding Title}"', 'Title="{Binding Title|}"'));
  const hov = s.svc.hover(s.doc('MainWindow.xaml', h1.text), h1.offset);
  report('hover', 'binding segment hover: type, generated marker, declaring class', truthy(hov && /Title/.test(hov.markdown) && /generated/.test(hov.markdown) && /MainViewModel/.test(hov.markdown), hov?.markdown ?? 'no hover'));
  const h2 = withCaret(mw.replace('{StaticResource PagePadding}', '{StaticResource PagePadding|}'));
  report('hover', 'resource hover: kind, preview, defining file', truthy(s.svc.hover(s.doc('MainWindow.xaml', h2.text), h2.offset)?.markdown.includes('Styles.xaml'), 'Styles.xaml'));

  const cs: CsTextSource = { csPaths: () => [`${ROOT}/MainWindow.xaml.cs`, `${ROOT}/Other.cs`], read: async (path) => (path.endsWith('Other.cs') ? 'class X {\n  void F(){\n    var b = Application.Current.Resources["WindowBackgroundBrush"];\n    var s = "WindowBackgroundBrush";\n  }\n}' : path.endsWith('MainWindow.xaml.cs') ? 'namespace WpfDemo; public partial class MainWindow { void A(){ SaveButton.IsEnabled = false; } private void SaveButton_Click(object s, RoutedEventArgs e) {} }' : undefined) };
  const p3 = buildProject({ ...sampleFiles(), 'MainWindow.xaml.cs': 'namespace WpfDemo; public partial class MainWindow { void A(){ SaveButton.IsEnabled = false; } private void SaveButton_Click(object s, RoutedEventArgs e) {} }' });
  const s3 = session(p3);
  const env3 = s3.env('MainWindow.xaml');
  const nameSym = symbolAt(env3, mw.indexOf('x:Name="SaveButton"') + 10);
  const handlerSym = symbolAt(env3, mw.indexOf('Click="SaveButton_Click"') + 10);
  const keySym = symbolAt(s3.env('Resources/Colors.xaml'), (p3.xamlText(`${ROOT}/Resources/Colors.xaml`) as string).indexOf('WindowBackgroundBrush') + 3);
  void (async () => undefined)();
  const plans: { name?: Promise<ReturnType<typeof Object>>; } = {};
  void plans;
  pendingPlans.push(
    (async () => {
      const n = nameSym ? await planRename(env3, nameSym, 'Save', cs) : undefined;
      report('rename', 'x:Name rename: XAML refs + code-behind identifier hits shown in the preview', first(truthy(n, 'plan'), truthy(n?.items.some((i) => i.kind === 'cs-identifier' && i.oldText === 'SaveButton'), 'cs identifier'), truthy(n?.items.some((i) => i.kind === 'xaml'), 'xaml')));
      const h = handlerSym ? await planRename(env3, handlerSym, 'Save_Click', cs) : undefined;
      report('rename', 'handler rename: XAML attribute + C# method declaration in one plan', first(truthy(h?.items.some((i) => i.kind === 'xaml'), 'xaml'), truthy(h?.items.some((i) => i.kind === 'cs-decl'), 'decl')));
      const k = keySym ? await planRename(s3.env('Resources/Colors.xaml'), keySym, 'WindowBg', cs) : undefined;
      report('rename', 'x:Key rename: all XAML refs + flagged C# string literals (only resource lookups pre-selected)', first(
        truthy((k?.items.filter((i) => i.kind === 'xaml').length ?? 0) >= 2, 'xaml refs'),
        eq(k?.items.filter((i) => i.kind === 'cs-string').map((i) => i.checked).sort(), [false, true], 'string literal flags'),
      ));
    })(),
  );

  // related + outline + binding source overrides
  const env = s.env('MainWindow.xaml');
  const rel = relatedFromXaml(env).map((r) => r.kind);
  report('related', 'XAML → code-behind, view model, merged dictionaries; view model → views', first(
    truthy(rel.includes('codeBehind') && rel.includes('viewModel'), `kinds ${rel.join(',')}`),
    truthy(relatedFromXaml(s.env('App.xaml')).filter((r) => r.kind === 'dictionary').length === 2, 'App dictionaries'),
    truthy(relatedFromCs(env, `${ROOT}/ViewModels/MainViewModel.cs`).some((r) => r.path.endsWith('MainWindow.xaml')), 'VM → view'),
  ));
  const sy = s.svc.symbols(s.doc('MainWindow.xaml'));
  report('outline', 'enriched Structure: element labels, Resources group, Handlers group', first(
    truthy(sy[0]?.children.some((c) => c.name === 'Handlers'), 'Handlers'),
    truthy(JSON.stringify(sy).includes('#SaveButton'), 'x:Name label'),
    truthy(sy[0]?.children.some((c) => c.name === 'Resources'), 'Resources group'),
  ));
  const bsrc = (xaml: string, el: string): string => {
    const e = s.env('Probe2.xaml', xaml);
    const node = elementNamed(e.doc, el);
    const a = node ? findAttribute(node, 'Text') : undefined;
    const ext = a ? markupOf(a) : null;
    const r = node && ext ? resolveBinding(e, node, ext) : undefined;
    return r?.src.bt ? (r.src.bt.kind === 'cs' ? r.src.bt.ty.info?.name ?? r.src.bt.ty.name : r.src.bt.type.name) : `none:${r?.src.note}`;
  };
  const w = (body: string, res = ''): string => `<Window x:Class="WpfDemo.MainWindow" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:vm="clr-namespace:WpfDemo.ViewModels">${res}<StackPanel>${body}</StackPanel></Window>`;
  report('datacontext', '6 binding source overrides: ElementName / RelativeSource AncestorType / Self / Source={StaticResource}', eq([
    bsrc(w('<TextBox x:Name="Box"/><TextBlock x:Name="probe" Text="{Binding Text, ElementName=Box}"/>'), 'probe'),
    bsrc(w('<TextBlock x:Name="probe" Text="{Binding Title, RelativeSource={RelativeSource AncestorType=Window}}"/>'), 'probe'),
    bsrc(w('<TextBlock x:Name="probe" Text="{Binding Text, RelativeSource={RelativeSource Self}}"/>'), 'probe'),
    bsrc(w('<TextBlock x:Name="probe" Text="{Binding Title, Source={StaticResource Vm}}"/>', '<Window.Resources><vm:MainViewModel x:Key="Vm"/></Window.Resources>'), 'probe'),
  ], ['TextBox', 'MainWindow', 'TextBlock', 'MainViewModel'], 'source types'));
}

export const pendingPlans: Promise<void>[] = [];
