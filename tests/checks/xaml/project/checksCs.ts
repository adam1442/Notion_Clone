import type { Report } from '../checkKit';
import { eq, first, truthy } from '../checkKit';
import { planHandlerInsertion, applyOffsetEdits } from '@/features/xaml/project/eventHandlers';
import { CsIndex } from '@/features/xaml/project/csindex/csIndex';
import { TypeQuery } from '@/features/xaml/project/csindex/typeQuery';
import { buildProject, dcLabel, sampleFiles, session, ROOT, wrap } from './harness';

const TRICKY = `using System;
using static System.Math;
using Alias = System.Collections.Generic.List<int>;
global using System.Linq;
namespace Demo.Core;

/// <summary>مدل نمای اصلی
/// second line</summary>
public partial class Tricky<T> : BaseVm<T>, IThing where T : class
{
    string a = "x { y } \\" // not a comment";
    string b = @"he said ""hi"" { ";
    string c = $"Hello {(items.Count > 0 ? "}" : "{")} {{x}}";
    string d = """
       raw "quoted" { 
       """;
    char e = '{';
    /* block { comment */
    public ObservableCollection<Customer> Customers { get; } = new();
    public Dictionary<string, List<int>> Map { get; set; } = new Dictionary<string, List<int>>();
    public int A, B = 3, C;
    public (int a, int b) Tup { get; set; }
    public int this[int i] => i;
    public static implicit operator int(Tricky<T> m) => 1;
    public static readonly DependencyProperty FooProperty = DependencyProperty.Register(nameof(Foo), typeof(string), typeof(Tricky<T>), new PropertyMetadata(null));
    public string Foo { get => (string)GetValue(FooProperty); set => SetValue(FooProperty, value); }
    public class Nested { public int Z { get; set; } }
    public void After() { var s = "}"; }
    public string نام‌خانوادگی { get; set; }
}
public record Customer(string Name, int Age) : Base(Name) { public string Extra => "e"; }
public enum Color { Red, Green = 2, Blue }
public delegate void Handler<T>(object sender, T args);
[assembly: XmlnsDefinition("http://demo/ns", "Demo.Core")]
`;

const PARTS = {
  a: `namespace Demo { public partial class Win : Window { public int FromA { get; set; } } }`,
  b: `namespace Demo;\npublic partial class Win { public string FromB => "b"; [ObservableProperty] private int _count; }`,
};

export function runCsChecks(report0: Report): void {
  const report = wrap(report0);
  const idx = new CsIndex();
  const t0 = performance.now();
  idx.setFile('/t/tricky.cs', TRICKY, '1');
  const q = new TypeQuery(idx);
  const tricky = q.findType('Demo.Core.Tricky');
  const names = new Set(tricky?.members.map((m) => m.name));
  report('csindex', 'tolerant tokenizer: literals/comments do not leak members', first(truthy(tricky, 'Tricky type'), eq([...names].filter((n) => ['a', 'b', 'c', 'd', 'e', 's'].includes(n)).sort(), ['a', 'b', 'c', 'd', 'e'], 'fields'), truthy(names.has('After') && names.has('Foo'), 'members after tricky strings')));
  report('csindex', 'generics, tuples, indexer, multi-field, nested type', first(
    eq(tricky?.members.find((m) => m.name === 'Map')?.type, 'Dictionary<string, List<int>>', 'Map type'),
    eq(tricky?.members.find((m) => m.name === 'Tup')?.type, '(int a, int b)', 'tuple'),
    truthy(names.has('this[]') && names.has('A') && names.has('B') && names.has('C'), 'indexer + A,B,C'),
    eq(q.findType('Demo.Core.Tricky.Nested')?.members.map((m) => m.name), ['Z'], 'nested'),
    eq(tricky?.generics, ['T'], 'generics'),
    eq(tricky?.bases, ['BaseVm<T>', 'IThing'], 'bases'),
  ));
  report('csindex', 'DependencyProperty registration → single property (dependency wrapper merged)', eq(tricky?.members.filter((m) => m.name === 'Foo').length, 1, 'Foo count'));
  report('csindex', 'Persian identifier + offsets', () => {
    const m = tricky?.members.find((x) => x.name.startsWith('نام'));
    return first(truthy(m, 'Persian member'), eq(TRICKY.slice(m?.nameStart, m?.nameEnd), m?.name, 'name slice'));
  });
  report('csindex', 'records (primary ctor → properties), enums, delegates, XML doc summary, assembly attrs', first(
    eq(q.findType('Demo.Core.Customer')?.members.map((m) => m.name).sort(), ['Age', 'Extra', 'Name'], 'record members'),
    eq(q.findType('Demo.Core.Color')?.members.map((m) => m.name), ['Red', 'Green', 'Blue'], 'enum'),
    eq(q.findType('Demo.Core.Handler')?.kind, 'delegate', 'delegate'),
    eq(tricky?.doc, 'مدل نمای اصلی second line', 'doc'),
    eq(q.namespacesForUri('http://demo/ns'), ['Demo.Core'], 'XmlnsDefinition'),
  ));
  report('csindex', 'partial classes merge across files (block + file-scoped namespace)', () => {
    idx.setFile('/t/a.cs', PARTS.a, '1');
    idx.setFile('/t/b.cs', PARTS.b, '1');
    const w = q.findType('Demo.Win');
    return first(truthy(w, 'Win'), eq(w?.parts.length, 2, 'parts'), eq(['FromA', 'FromB', 'Count'].every((n) => w?.members.some((m) => m.name === n)), true, 'members'));
  });
  report('csindex', 'incremental: replacing a file re-merges only that type; remove drops it', () => {
    idx.setFile('/t/b.cs', `namespace Demo;\npublic partial class Win { public int Only => 1; }`, '2');
    const w = q.findType('Demo.Win');
    const gone = !w?.members.some((m) => m.name === 'FromB');
    idx.removeFile('/t/a.cs');
    idx.removeFile('/t/b.cs');
    return first(truthy(gone, 'old member gone'), eq(q.findType('Demo.Win'), undefined, 'removed'));
  });

  const p = buildProject(sampleFiles());
  const vm = p.q.findType('WpfDemo.ViewModels.MainViewModel');
  const gen = (n: string): string | undefined => vm?.members.find((m) => m.name === n && m.source === 'generated')?.type;
  report('toolkit', '[ObservableProperty] _name / m_name / Persian → Title, IsBusy, SelectedCustomer, نام', eq(['Title', 'IsBusy', 'SelectedCustomer', 'نام'].map(gen), ['string', 'bool', 'Customer?', 'string'], 'generated types'));
  report('toolkit', '[RelayCommand] → SaveCommand/LoadCommand (Async stripped)/DeleteCommand<T>', eq([gen('SaveCommand'), gen('LoadCommand'), gen('DeleteCommand')], ['IRelayCommand', 'IAsyncRelayCommand', 'IRelayCommand<Customer?>'], 'commands'));
  report('toolkit', 'partial-property form stays a single declared property', () => {
    const i2 = new CsIndex();
    i2.setFile('/x.cs', `partial class V : ObservableObject { [ObservableProperty] public partial string Foo { get; set; } }`, '1');
    return eq(new TypeQuery(i2).findType('V')?.members.filter((m) => m.name === 'Foo').length, 1, 'Foo');
  });
  report('typequery', 'open vs closed types (unknown base ⇒ open, ObservableObject ⇒ closed)', first(
    eq(p.q.isOpen(vm!), false, 'MainViewModel closed'),
    eq(p.q.isOpen(p.q.findType('WpfDemo.Models.Customer')!), false, 'Customer closed'),
    eq(p.q.isOpen(q.findType('Demo.Core.Tricky')!), true, 'Tricky open'),
  ));
  report('typequery', 'elementTypeOf: ObservableCollection<X>, arrays, IEnumerable, dictionaries', () => {
    const ctx = { file: '', ns: 'WpfDemo.Models' };
    const e = (t: string): string | undefined => p.q.elementTypeOf(p.q.resolveTypeText(t, ctx))?.name;
    return eq([e('ObservableCollection<Customer>'), e('Customer[]'), e('IEnumerable<Customer>'), e('List<Address>'), e('Dictionary<string, Customer>')], ['Customer', 'Customer', 'Customer', 'Address', 'KeyValuePair'], 'element types');
  });
  report('typequery', 'derivedFrom(IValueConverter) / resolveTypeName via usings and namespaces', first(
    eq(p.q.derivedFrom('IValueConverter').map((t) => t.name), ['BoolToVisibilityConverter'], 'converters'),
    eq(p.q.resolveTypeName('Customer', { file: `${ROOT}/ViewModels/MainViewModel.cs`, ns: 'WpfDemo.ViewModels' })?.fullName, 'WpfDemo.Models.Customer', 'using resolve'),
  ));
  report('perf', '3 000 synthetic C# files index incrementally', () => {
    const big = new CsIndex();
    const body = Array.from({ length: 30 }, (_, i) => `    public string P${i} { get; set; }\n    public void M${i}(int x) { var s = "}"; }`).join('\n');
    const t1 = performance.now();
    for (let i = 0; i < 3000; i++) big.setFile(`/big/F${i}.cs`, `namespace N${i % 20};\npublic class C${i} : Base { \n${body}\n}`, '1');
    const ms = performance.now() - t1;
    const s = big.stats();
    return first(eq(s.types, 3000, 'types'), truthy(ms < 20000, `index time ${ms.toFixed(0)} ms`));
  });
  void t0;

  // DataContext inference — the six strategies + source overrides
  const s = session(p);
  const base = (body: string, root = '', cb = ''): string => `<Window x:Class="WpfDemo.MainWindow" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:d="http://schemas.microsoft.com/expression/blend/2008" xmlns:vm="clr-namespace:WpfDemo.ViewModels" xmlns:m="clr-namespace:WpfDemo.Models" ${root}>${cb}${body}</Window>`;
  const P = 'Probe.xaml';
  const dc = (xaml: string): string => dcLabel(s, P, xaml);
  report('datacontext', '1 d:DesignInstance Type=…', eq(dc(base('<Grid x:Name="probe"/>', 'd:DataContext="{d:DesignInstance Type=vm:MainViewModel}"')), 'MainViewModel:design', 'dc'));
  report('datacontext', '1b {d:DesignInstance vm:MainViewModel} positional / {x:Type}', first(
    eq(dc(base('<Grid x:Name="probe"/>', 'd:DataContext="{d:DesignInstance vm:MainViewModel}"')), 'MainViewModel:design', 'positional'),
    eq(dc(base('<Grid x:Name="probe"/>', 'd:DataContext="{d:DesignInstance {x:Type vm:MainViewModel}}"')), 'MainViewModel:design', 'x:Type'),
  ));
  report('datacontext', '2 DataTemplate DataType / x:DataType', first(
    eq(dc(base('<ListBox><ListBox.ItemTemplate><DataTemplate DataType="{x:Type m:Customer}"><TextBlock x:Name="probe"/></DataTemplate></ListBox.ItemTemplate></ListBox>')), 'Customer:datatype', 'x:Type'),
    eq(dc(base('<ListBox><ListBox.ItemTemplate><DataTemplate DataType="m:Customer"><TextBlock x:Name="probe"/></DataTemplate></ListBox.ItemTemplate></ListBox>')), 'Customer:datatype', 'plain'),
  ));
  report('datacontext', '3 <X.DataContext><local:Vm/></X.DataContext> (nearest wins)', eq(dc(base('<Grid><Grid.DataContext><vm:MainViewModel/></Grid.DataContext><Grid><Border x:Name="probe"/></Grid></Grid>')), 'MainViewModel:element', 'dc'));
  report('datacontext', '4 item type from ItemsSource="{Binding Customers}" inline DataTemplate', eq(dc(base('<ListView ItemsSource="{Binding Customers}"><ListView.ItemTemplate><DataTemplate><TextBlock x:Name="probe"/></DataTemplate></ListView.ItemTemplate></ListView>', 'd:DataContext="{d:DesignInstance vm:MainViewModel}"')), 'Customer:item', 'item'));
  report('datacontext', '5 code-behind: DataContext = new Vm(); ctor parameter; GetService<T>()', () => {
    const xaml = base('<Grid x:Name="probe"/>');
    const variants: [string, string][] = [
      ['new', 'public partial class MainWindow : Window { public MainWindow() { InitializeComponent(); DataContext = new MainViewModel(); } }'],
      ['this.', 'public partial class MainWindow : Window { public MainWindow() { InitializeComponent(); this.DataContext = new MainViewModel(); } }'],
      ['ctor param', 'public partial class MainWindow : Window { public MainWindow(MainViewModel vm) { InitializeComponent(); DataContext = vm; } }'],
      ['local var', 'public partial class MainWindow : Window { public MainWindow() { var vm = new MainViewModel(); DataContext = vm; } }'],
      ['generic', 'public partial class MainWindow : Window { public MainWindow() { DataContext = Ioc.Default.GetRequiredService<MainViewModel>(); } }'],
      ['field', 'public partial class MainWindow : Window { private readonly MainViewModel _vm = new(); public MainWindow() { DataContext = _vm; } }'],
    ];
    const results: string[] = [];
    for (const [, code] of variants) {
      const files = sampleFiles();
      files['MainWindow.xaml.cs'] = `using WpfDemo.ViewModels;\nnamespace WpfDemo;\n${code}`;
      files['MainWindow.xaml'] = xaml;
      results.push(dcLabel(session(buildProject(files)), 'MainWindow.xaml', xaml));
    }
    return eq(results, variants.map(() => 'MainViewModel:codebehind'), 'code-behind variants');
  });
}

export function runHandlerChecks(report0: Report): void {
  const report = wrap(report0);
  const p = buildProject(sampleFiles());
  const run = (file: string, text: string, req: { className: string; handlerName: string; argsType: string; async?: boolean }): string => {
    const plan = planHandlerInsertion(p, `${ROOT}/${file}`, text, req);
    return 'error' in plan ? `ERR:${plan.error}` : applyOffsetEdits(text, plan.edits);
  };
  const win = p.cs.getType('WpfDemo.MainWindow')!.primary;
  void win;
  const block = `using System.Windows;\n\nnamespace WpfDemo.Views\n{\n    public partial class CustomerView : UserControl\n    {\n        public CustomerView()\n        {\n            InitializeComponent();\n        }\n    }\n}\n`;
  const out1 = run('Views/CustomerView.xaml.cs', block.replace('WpfDemo.Views', 'WpfDemo.Views').replace('CustomerView : UserControl', 'CustomerView : UserControl'), { className: 'WpfDemo.Views.CustomerView', handlerName: 'Button_Click', argsType: 'RoutedEventArgs' });
  report('handlers', 'block-scoped namespace: indentation, blank line, valid brace balance', first(
    truthy(out1.includes('        private void Button_Click(object sender, RoutedEventArgs e)\n        {\n        }\n    }\n}'), 'method placed at class indentation'),
    truthy(out1.includes('        }\n\n        private void Button_Click'), 'blank line before the method'),
  ));
  const file = `using System.Windows;\r\n\r\nnamespace WpfDemo;\r\n\r\npublic partial class MainWindow : Window\r\n{\r\n    public MainWindow()\r\n    {\r\n    }\r\n}\r\n`;
  const out2 = run('MainWindow.xaml.cs', file, { className: 'WpfDemo.MainWindow', handlerName: 'Save_Click', argsType: 'RoutedEventArgs' });
  report('handlers', 'file-scoped namespace + CRLF kept (no lone LF introduced)', first(truthy(out2.includes('    private void Save_Click'), 'indent'), truthy(!/[^\r]\n/.test(out2), 'EOL preserved')));
  const out3 = run('MainWindow.xaml.cs', `namespace WpfDemo;\npublic partial class MainWindow : Window\n{\n}\n`, { className: 'WpfDemo.MainWindow', handlerName: 'List_MouseDown', argsType: 'MouseButtonEventArgs' });
  report('handlers', 'adds `using System.Windows.Input;` when missing (empty class, LF)', first(truthy(out3.startsWith('using System.Windows.Input;\n\nnamespace WpfDemo;'), 'using at top'), truthy(out3.includes('{\n    private void List_MouseDown(object sender, MouseButtonEventArgs e)'), 'method in empty body')));
  const out4 = run('MainWindow.xaml.cs', `using System;\nusing System.Windows;\n\nnamespace WpfDemo;\n\npublic partial class MainWindow : Window\n{\n\tvoid A() { }\n}\n`, { className: 'WpfDemo.MainWindow', handlerName: 'X_TextChanged', argsType: 'TextChangedEventArgs' });
  report('handlers', 'tab indentation detected; using inserted in sorted position', first(truthy(out4.includes('using System.Windows;\nusing System.Windows.Controls;\n'), 'sorted using'), truthy(out4.includes('\n\tprivate void X_TextChanged'), 'tab indent')));
  const out5 = run('MainWindow.xaml.cs', `using System.Windows;\nnamespace WpfDemo;\npublic partial class MainWindow : Window { }\n`, { className: 'WpfDemo.MainWindow', handlerName: 'Load_ClickAsync', argsType: 'RoutedEventArgs' });
  report('handlers', 'async void for Async-looking names; same-line `{ }` class body', first(truthy(out5.includes('private async void Load_ClickAsync'), 'async void'), truthy(out5.includes('await Task.CompletedTask;'), 'await'), truthy(!out5.includes('{ }'), 'body expanded')));
  report('handlers', 'refuses to duplicate an existing method', truthy(run('MainWindow.xaml.cs', p.cs.getType('WpfDemo.MainWindow') ? `namespace WpfDemo;\npublic partial class MainWindow : Window { void SaveButton_Click(object s, RoutedEventArgs e) {} }` : '', { className: 'WpfDemo.MainWindow', handlerName: 'SaveButton_Click', argsType: 'RoutedEventArgs' }).startsWith('ERR:'), 'error'));
}
