import type { Report } from '../../dev/checkKit';
import { eq, first, truthy } from '../../dev/checkKit';
import { parseXaml } from '../../parser/parse';
import { loadBuiltinCatalog } from '../../catalog/index';
import { clrNameOf } from '../clr';
import { applyFilter, classify, quotedIdentifiers, GENERATED_HINT, type FilterContext } from '../filter';
import { extractNames, signatureOf } from '../names';
import type { ResolvedElementType } from '../types';

const G = 'codebehind';
const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const unknown = (el: { name: { local: string } }): ResolvedElementType => ({ typeName: el.name.local, kind: 'unknown' });

const SAMPLE = `<Window x:Class="App.MainWindow" ${NS}>
  <Window.Resources>
    <SolidColorBrush x:Name="accent" Color="Red"/>
    <DataTemplate x:Key="t"><TextBlock x:Name="inTemplate"/></DataTemplate>
    <Style x:Key="s" TargetType="Button"><Setter Property="Template"><Setter.Value><ControlTemplate><Border x:Name="inControlTemplate"/></ControlTemplate></Setter.Value></Setter></Style>
    <HierarchicalDataTemplate x:Key="h"><TextBlock x:Name="inHier"/></HierarchicalDataTemplate>
  </Window.Resources>
  <Grid>
    <Grid.RowDefinitions><RowDefinition Name="row0"/></Grid.RowDefinitions>
    <Button x:Name="btnSave" Content="Save" Click="Save_Click"/>
    <TextBox Name="txtInput" x:FieldModifier="public"/>
    <ListBox x:Name="list"><ListBox.ItemsPanel><ItemsPanelTemplate><StackPanel x:Name="inPanel"/></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>
    <Button x:Name="{Binding X}"/><Button x:Name="1bad"/><Button x:Name="btnSave"/>
  </Grid>
</Window>`;

const ctx: FilterContext = { names: new Set(['btnSave', 'txtInput']), className: 'MainWindow', paired: true };
const diag = (code: string, message: string): { code: string; message: string; range: { start: { line: number; character: number }; end: { line: number; character: number } } } => ({ code, message, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } });

export async function runCodeBehindChecks(report: Report): Promise<void> {
  const ex = extractNames(parseXaml(SAMPLE, 0), 'MainWindow.xaml', { resolve: unknown, eventNames: () => new Set(['Click']) });
  const names = ex.names.map((n) => n.name);
  report(G, 'root-scope names only (templates/styles excluded)', eq(names, ['accent', 'row0', 'btnSave', 'txtInput', 'list']));
  report(G, 'x:Class extracted', eq(ex.className, 'App.MainWindow'));
  report(G, 'x:Name and Name both counted; source recorded', eq(ex.names.filter((n) => n.name === 'txtInput' || n.name === 'btnSave').map((n) => n.source), ['x:Name', 'Name']));
  report(G, 'x:FieldModifier respected (default internal)', eq([ex.names.find((n) => n.name === 'txtInput')?.modifier, ex.names.find((n) => n.name === 'btnSave')?.modifier], ['public', 'internal']));
  report(G, 'markup-extension / invalid / duplicate names ignored', eq(names.filter((n) => n === 'btnSave').length, 1));
  report(G, 'line numbers are 1-based', eq(ex.names.find((n) => n.name === 'btnSave')?.line, 10));
  report(G, 'handlers fingerprinted', eq(ex.handlers, ['Button.Click=Save_Click']));
  report(G, 'no x:Class → nothing generated', eq(extractNames(parseXaml(`<Window ${NS}><Button x:Name="a"/></Window>`, 0), 'a.xaml', { resolve: unknown }).className, undefined));
  report(G, 'names limited', eq(extractNames(parseXaml(SAMPLE, 0), 'a.xaml', { resolve: unknown, max: 2 }).truncated, true));

  const s1 = signatureOf(ex);
  const renamed = extractNames(parseXaml(SAMPLE.replace('"btnSave"', '"btnSave2"'), 0), 'MainWindow.xaml', { resolve: unknown, eventNames: () => new Set(['Click']) });
  const handler = extractNames(parseXaml(SAMPLE.replace('Save_Click', 'Other_Click'), 0), 'MainWindow.xaml', { resolve: unknown, eventNames: () => new Set(['Click']) });
  const content = extractNames(parseXaml(SAMPLE.replace('Content="Save"', 'Content="Store"'), 0), 'MainWindow.xaml', { resolve: unknown, eventNames: () => new Set(['Click']) });
  report(G, 'signature changes with names and handlers, not with content', first(eq(s1 !== signatureOf(renamed), true, 'rename'), eq(s1 !== signatureOf(handler), true, 'handler'), eq(s1, signatureOf(content), 'content')));

  report(G, 'quoted identifiers (ASCII and typographic quotes)', first(eq(quotedIdentifiers("The name 'btnSave' does not exist in the current context"), ['btnSave']), eq(quotedIdentifiers('«x» ‘MainWindow’ … ‘btnSave’'), ['MainWindow', 'btnSave'])));
  report(G, 'CS0103 for an x:Name matches', eq(classify(diag('CS0103', "The name 'btnSave' does not exist in the current context"), ctx), { kind: 'name', identifier: 'btnSave' }));
  report(G, 'CS0103 for another name is not touched', eq(classify(diag('CS0103', "The name 'other' does not exist in the current context"), ctx), null));
  report(G, 'InitializeComponent only for paired classes', first(eq(classify(diag('CS0103', "The name 'InitializeComponent' does not exist in the current context"), ctx)?.kind, 'initialize'), eq(classify(diag('CS0103', "The name 'InitializeComponent' does not exist in the current context"), { ...ctx, paired: false }), null)));
  report(G, 'CS1061/CS0117 need the code-behind class and a XAML name', first(
    eq(classify(diag('CS1061', "'MainWindow' does not contain a definition for 'btnSave' and no accessible extension method 'btnSave' accepting a first argument of type 'MainWindow' could be found"), ctx)?.kind, 'member'),
    eq(classify(diag('CS1061', "'Button' does not contain a definition for 'btnSave'"), ctx), null, 'other class'),
    eq(classify(diag('CS0117', "'MainWindow' does not contain a definition for 'txtInput'"), ctx)?.kind, 'member'),
    eq(classify(diag('CS1061', "'App.MainWindow' does not contain a definition for 'nope'"), ctx), null, 'other member'),
  ));
  report(G, 'message-only fallback when the code is missing', eq(classify({ code: undefined, message: "The name 'btnSave' does not exist in the current context" }, ctx)?.kind, 'name'));
  report(G, 'unrelated diagnostics (incl. handler stubs) are never touched', first(
    eq(classify(diag('CS0246', "The type or namespace name 'btnSave' could not be found"), ctx), null),
    eq(classify(diag('CS8321', "The local function 'Save_Click' is declared but never used"), ctx), null),
    eq(classify(diag('CS0111', "Type 'MainWindow' already defines a member called 'Save_Click' with the same parameter types"), ctx), null),
  ));
  const items = [diag('CS0103', "The name 'btnSave' does not exist in the current context"), diag('CS0246', 'x')] as unknown as Parameters<typeof applyFilter>[0];
  const hint = applyFilter(items, ctx, 'hint');
  const drop = applyFilter(items, ctx, 'drop');
  report(G, 'hint mode downgrades; drop mode removes; untouched list keeps identity', first(
    eq(hint.items.map((d) => d.severity), [4, undefined]), truthy(String(hint.items[0].message).includes(GENERATED_HINT), 'hint text'), eq(drop.items.length, 1),
    eq(applyFilter([items[1]], ctx, 'hint').items.length, 1),
  ));

  const cat = await loadBuiltinCatalog();
  const clr = (n: string): string | undefined => {
    const t = cat.findType(n);
    return t ? clrNameOf(cat, t) : undefined;
  };
  report(G, 'CLR names of catalog types', eq(['Button', 'Rectangle', 'Window', 'SolidColorBrush', 'TextBlock', 'ToggleButton', 'Storyboard', 'Run', 'Style'].map(clr), [
    'System.Windows.Controls.Button', 'System.Windows.Shapes.Rectangle', 'System.Windows.Window', 'System.Windows.Media.SolidColorBrush', 'System.Windows.Controls.TextBlock',
    'System.Windows.Controls.Primitives.ToggleButton', 'System.Windows.Media.Animation.Storyboard', 'System.Windows.Documents.Run', 'System.Windows.Style',
  ]));
}
