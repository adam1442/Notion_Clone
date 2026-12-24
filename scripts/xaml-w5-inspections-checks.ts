// W5 WP-B: Rider-class inspections + Alt+Enter fixes. Each rule: ≥4 positive, ≥4 negative cases, zero findings on every shipped XAML fixture/sample/template.
import { MAIN_WINDOW_XAML } from '../tests/fixtures/xamlSamples';
import { WPF_SAMPLE_FILES } from '../tests/fixtures/wpfSample';
import { makeCatalog } from '../tests/checks/xaml/selfChecksService';
import { FIXTURES } from '../tests/checks/xaml/fixtures';
import { findInspections, inspectionDiagnostics, INSPECTION_IDS, INSPECTIONS, type InspectionId } from '@/features/xaml/inspections/inspections';
import { parseXaml } from '@/features/xaml/parser/parse';
import { actionById, REFACTOR_ACTIONS } from '@/features/xaml/x3/refactor/registry';
import { applyChanges, DEFAULT_REF_SETTINGS, type RefCtx, type RefIO } from '@/features/xaml/x3/refactor/types';
import { commandNameFor } from '@/features/xaml/x3/refactor/inspectionFixes';
import { diagnoseDocument } from '@/features/xaml/service/diagnostics';
import { DEFAULT_SETTINGS } from '@/features/xaml/service/types';
const pending: Promise<void>[] = [];
import { all, eq, finish, ok, results, t } from './w5-kit';
import { readFileSync, readdirSync } from 'node:fs';

const cat = makeCatalog();
const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const W = (body: string): string => `<Window xmlns="${P}" xmlns:x="${X}" xmlns:d="http://schemas.microsoft.com/expression/blend/2008">\n${body}\n</Window>\n`;
const find = (id: InspectionId, body: string, withCat = true) => findInspections({ cat: withCat ? cat : undefined }, parseXaml(W(body), 1), new Set([id]));
const count = (id: InspectionId, body: string): number => find(id, body).length;

type Case = [string, string, number];
function table(id: InspectionId, pos: Case[], neg: Case[]): void {
  for (const [n, body, k] of pos) t(id, `+ ${n}`, () => eq(count(id, body), k, 'findings'));
  for (const [n, body] of neg) t(id, `- ${n}`, () => eq(count(id, body), 0, 'findings'));
}

// ---------------- 1. virtualization
const LB = 'ItemsSource="{Binding Items}"';
table('virtualization', [
  ['ListBox in ScrollViewer', `<ScrollViewer><ListBox ${LB}/></ScrollViewer>`, 1],
  ['ListView in vertical StackPanel', `<StackPanel><ListView ${LB}/></StackPanel>`, 1],
  ['CanContentScroll=False', `<ListBox ${LB} ScrollViewer.CanContentScroll="False"/>`, 1],
  ['IsVirtualizing=False', `<DataGrid ${LB} VirtualizingPanel.IsVirtualizing="False"/>`, 1],
  ['ItemsPanel StackPanel', `<ListBox ${LB}><ListBox.ItemsPanel><ItemsPanelTemplate><StackPanel/></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>`, 1],
  ['DataGrid EnableRowVirtualization=False', `<DataGrid ${LB} EnableRowVirtualization="False"/>`, 1],
  ['TreeView through Grid inside ScrollViewer', `<ScrollViewer><Grid><TreeView ${LB}/></Grid></ScrollViewer>`, 1],
  ['ItemsPanel WrapPanel (data bound)', `<ListView ${LB}><ListView.ItemsPanel><ItemsPanelTemplate><WrapPanel/></ItemsPanelTemplate></ListView.ItemsPanel></ListView>`, 1],
], [
  ['ListBox in Grid', `<Grid><ListBox ${LB}/></Grid>`, 0],
  ['fixed Height list in ScrollViewer', `<ScrollViewer><ListBox ${LB} Height="200"/></ScrollViewer>`, 0],
  ['horizontal-only ScrollViewer', `<ScrollViewer VerticalScrollBarVisibility="Disabled" HorizontalScrollBarVisibility="Auto"><ListBox ${LB}/></ScrollViewer>`, 0],
  ['horizontal StackPanel', `<StackPanel Orientation="Horizontal"><ListBox ${LB}/></StackPanel>`, 0],
  ['few inline items in ScrollViewer', '<ScrollViewer><ListBox><ListBoxItem>a</ListBoxItem><ListBoxItem>b</ListBoxItem></ListBox></ScrollViewer>', 0],
  ['inside a DataTemplate', `<Window.Resources><DataTemplate x:Key="T"><Grid><ListBox ${LB}/></Grid></DataTemplate></Window.Resources>`, 0],
  ['IsVirtualizing=True', `<ListBox ${LB} VirtualizingPanel.IsVirtualizing="True"/>`, 0],
  ['VirtualizingStackPanel as ItemsPanel', `<ListBox ${LB}><ListBox.ItemsPanel><ItemsPanelTemplate><VirtualizingStackPanel/></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>`, 0],
  ['constrained intermediate Grid', `<StackPanel><Grid Height="300"><ListBox ${LB}/></Grid></StackPanel>`, 0],
  ['ComboBox is not a list host', `<ScrollViewer><ComboBox ${LB}/></ScrollViewer>`, 0],
  ['small ItemsPanel (no data source)', '<ListBox><ListBox.ItemsPanel><ItemsPanelTemplate><StackPanel/></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>', 0],
]);
t('virtualization', 'works without a catalog (name based)', () => eq(find('virtualization', `<ScrollViewer><ListBox ${LB}/></ScrollViewer>`, false).length, 1));
t('virtualization', 'kinds are distinguishable', () => eq(find('virtualization', `<ScrollViewer><ListBox ${LB}/></ScrollViewer>`).map((f) => f.kind), ['scrollviewer']));

// ---------------- 2. redundant attributes + thickness
table('redundantAttribute', [
  ['Margin=0', '<Button Margin="0"/>', 1], ['Margin=0,0,0,0', '<Button Margin="0,0,0,0"/>', 1], ['Grid.Row=0 in Grid', '<Grid><Button Grid.Row="0"/></Grid>', 1],
  ['Visibility=Visible', '<TextBlock Visibility="Visible"/>', 1], ['HorizontalAlignment=Stretch', '<Button HorizontalAlignment="Stretch"/>', 1],
  ['only explicit 0 siblings', '<Grid><Button Grid.Row="0"/><Button Grid.Row="0"/></Grid>', 2], ['two at once', '<Button Margin="0" VerticalAlignment="Stretch"/>', 2], ['Grid.ColumnSpan=1', '<Grid><Button Grid.ColumnSpan="1"/></Grid>', 1], ['Opacity=1', '<Border Opacity="1"/>', 1],
], [
  ['Margin=1', '<Button Margin="1"/>', 0], ['Grid.Row on a StackPanel child', '<StackPanel><Button Grid.Row="0"/></StackPanel>', 0], ['styled element', '<Button Style="{StaticResource S}" Margin="0"/>', 0],
  ['binding', '<Button Margin="{Binding M}"/>', 0], ['Collapsed', '<Button Visibility="Collapsed"/>', 0], ['Setter', '<Style TargetType="Button"><Setter Property="Margin" Value="0"/></Style>', 0],
  ['Grid.Row=1', '<Grid><Button Grid.Row="1"/></Grid>', 0], ['explicit 0 next to explicit 1 (readability)', '<Grid><Button Grid.Row="0"/><Button Grid.Row="1"/></Grid>', 0], ['design-time d:Margin', '<Button d:Margin="0"/>', 0], ['Center alignment', '<Button HorizontalAlignment="Center"/>', 0],
]);
table('simplifyThickness', [
  ['4 equal', '<Button Margin="5,5,5,5"/>', 1], ['2 equal', '<Button Margin="4,4"/>', 1], ['space separated Padding', '<Button Padding="2 2 2 2"/>', 1], ['BorderThickness', '<Border BorderThickness="1,1,1,1"/>', 1],
], [
  ['single', '<Button Margin="5"/>', 0], ['different', '<Button Margin="5,4,5,4"/>', 0], ['pair different', '<Button Margin="1,2"/>', 0], ['binding', '<Button Margin="{Binding M}"/>', 0], ['zero is redundant not simplify', '<Button Margin="0,0,0,0"/>', 0],
]);

// ---------------- 3. redundant containers
const names = (id: InspectionId, body: string): string[] => find(id, body).map((f) => f.el.name.local);
table('redundantContainer', [
  ['Border in StackPanel', '<StackPanel><Border><Button/></Border><TextBlock Text="x"/></StackPanel>', 1], ['Grid in Grid', '<Grid><Grid><Button/></Grid><TextBlock Text="x"/></Grid>', 1],
  ['StackPanel in StackPanel', '<StackPanel><StackPanel><Button/></StackPanel><TextBlock Text="x"/></StackPanel>', 1], ['Grid in Border', '<Border Background="Red"><Grid><Button/></Grid></Border>', 1],
], [
  ['Grid with attribute', '<Grid Margin="5"><Button/></Grid>', 0], ['two children', '<Grid><Button/><Button/></Grid>', 0], ['StackPanel inside Grid (changes layout)', '<Grid><StackPanel><Button/></StackPanel><TextBlock Text="x"/></Grid>', 0],
  ['Border with background', '<Border Background="Red"><Button/></Border>', 0], ['Grid with definitions', '<Grid><Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions><Button/></Grid>', 0],
  ['comment inside', '<StackPanel><Grid><!-- keep --><Button/></Grid><TextBlock Text="x"/></StackPanel>', 0], ['self closing', '<StackPanel><Grid/><TextBlock Text="x"/></StackPanel>', 0],
  ['StackPanel inside horizontal StackPanel', '<StackPanel Orientation="Horizontal"><StackPanel><Button/></StackPanel><Button/></StackPanel>', 0],
]);
t('redundantContainer', 'reports the container, not the child', () => eq(names('redundantContainer', '<StackPanel><Border><Button/></Border><TextBlock Text="x"/></StackPanel>'), ['Border']));

// ---------------- 4. empty text / grid overlap / setters / BasedOn / expanded
table('emptyText', [['TextBlock', '<StackPanel><TextBlock/><Button/></StackPanel>', 1], ['Label', '<Label />', 1], ['with margin', '<TextBlock Margin="5"/>', 1], ['Grid.Row only', '<Grid><TextBlock Grid.Row="1"/></Grid>', 1]], [
  ['Text', '<TextBlock Text="x"/>', 0], ['named', '<TextBlock x:Name="T"/>', 0], ['content', '<TextBlock>hi</TextBlock>', 0], ['inline', '<TextBlock><Run Text="a"/></TextBlock>', 0], ['binding', '<TextBlock Foreground="{Binding C}"/>', 0],
  ['Name', '<TextBlock Name="T"/>', 0], ['styled', '<TextBlock Style="{StaticResource S}"/>', 0], ['spacer with Height', '<TextBlock Height="10"/>', 0], ['designer text', '<TextBlock d:Text="sample"/>', 0], ['Label Content', '<Label Content="a"/>', 0],
]);
const G2 = '<Grid.RowDefinitions><RowDefinition/><RowDefinition/></Grid.RowDefinitions>';
table('gridOverlap', [
  ['two loose in 2-row Grid', `<Grid>${G2}<Button/><TextBlock Text="a"/></Grid>`, 1], ['shorthand rows', '<Grid RowDefinitions="Auto,*"><Button/><TextBlock Text="a"/></Grid>', 1], ['columns', '<Grid ColumnDefinitions="*,*"><Button/><Button/></Grid>', 1],
  ['three loose', `<Grid>${G2}<Button/><Button/><Button/></Grid>`, 2], ['third has row', `<Grid>${G2}<Button/><Button/><Button Grid.Row="1"/></Grid>`, 1],
], [
  ['single row (overlay)', '<Grid><Button/><TextBlock Text="a"/></Grid>', 0], ['explicit rows', `<Grid>${G2}<Button Grid.Row="0"/><Button Grid.Row="1"/></Grid>`, 0], ['one loose only', `<Grid>${G2}<Button/><Button Grid.Row="1"/></Grid>`, 0],
  ['visibility toggled', `<Grid>${G2}<Button Visibility="Collapsed"/><Button/></Grid>`, 0], ['z-index overlay', `<Grid>${G2}<Button Panel.ZIndex="2"/><Button/></Grid>`, 0], ['styled (triggers)', `<Grid>${G2}<Button Style="{StaticResource S}"/><Button/></Grid>`, 0],
  ['no definitions', '<Grid><Button/><Button/></Grid>', 0],
]);
const S = (inner: string): string => `<Window.Resources><Style TargetType="Button">${inner}</Style></Window.Resources>`;
table('duplicateSetter', [
  ['same property', S('<Setter Property="Margin" Value="1"/><Setter Property="Margin" Value="2"/>'), 1], ['three', S('<Setter Property="Margin" Value="1"/><Setter Property="Margin" Value="2"/><Setter Property="Margin" Value="3"/>'), 2],
  ['in Trigger', S('<Style.Triggers><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="1"/><Setter Property="Opacity" Value="2"/></Trigger></Style.Triggers>'), 1],
  ['same TargetName', S('<Setter Property="Background" Value="Red" TargetName="b"/><Setter Property="Background" Value="Blue" TargetName="b"/>'), 1],
], [
  ['different properties', S('<Setter Property="Margin" Value="1"/><Setter Property="Padding" Value="2"/>'), 0], ['different TargetName', S('<Setter Property="Background" Value="Red" TargetName="a"/><Setter Property="Background" Value="Blue" TargetName="b"/>'), 0],
  ['style vs trigger', S('<Setter Property="Opacity" Value="1"/><Style.Triggers><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.5"/></Trigger></Style.Triggers>'), 0],
  ['two styles', '<Window.Resources><Style TargetType="Button"><Setter Property="Margin" Value="1"/></Style><Style TargetType="TextBox"><Setter Property="Margin" Value="1"/></Style></Window.Resources>', 0],
]);
const ST = (...defs: [string, string?][]): string => `<Window.Resources>${defs.map(([k, b]) => `<Style x:Key="${k}" TargetType="Button"${b ? ` BasedOn="{StaticResource ${b}}"` : ''}/>`).join('')}</Window.Resources>`;
table('basedOnCycle', [
  ['self', ST(['A', 'A']), 1], ['two cycle', ST(['A', 'B'], ['B', 'A']), 2], ['three cycle', ST(['A', 'B'], ['B', 'C'], ['C', 'A']), 3], ['cycle with tail', ST(['T', 'A'], ['A', 'B'], ['B', 'A']), 2],
], [
  ['chain', ST(['A', 'B'], ['B', 'C'], ['C']), 0], ['unknown base', ST(['A', 'Nope']), 0], ['no BasedOn', ST(['A'], ['B']), 0], ['dynamic ref to another', '<Window.Resources><Style x:Key="A" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}"/></Window.Resources>', 0],
]);
table('expandedEmpty', [['Button', '<Button></Button>', 1], ['property element', '<Grid><Grid.Resources></Grid.Resources></Grid>', 1], ['whitespace', '<Button> </Button>', 1], ['with attrs', '<Button Content="a"></Button>', 1]], [
  ['self closing', '<Button />', 0], ['text', '<TextBlock>a</TextBlock>', 0], ['children', '<Border><Button/></Border>', 0], ['xml:space', '<TextBlock xml:space="preserve"> </TextBlock>', 0],
]);

// ---------------- 5. severities, Power Save, markers
t('settings', 'every rule has a unique code and title', () => ok(new Set(INSPECTION_IDS.map((i) => INSPECTIONS[i].code)).size === INSPECTION_IDS.length && INSPECTION_IDS.every((i) => INSPECTIONS[i].title), 'unique'));
t('settings', 'severity off silences a rule', () => eq(inspectionDiagnostics({ cat }, parseXaml(W('<Button Margin="0"/>'), 1), (id) => (id === 'redundantAttribute' ? 'off' : INSPECTIONS[id].default)).length, 0));
t('settings', 'severity override reaches the marker', () => eq(inspectionDiagnostics({ cat }, parseXaml(W('<Button Margin="0"/>'), 1), (id) => (id === 'redundantAttribute' ? 'warning' : 'off'))[0]?.severity, 'warning'));
t('settings', 'redundantAttribute marker is faded (unnecessary)', () => eq(inspectionDiagnostics({ cat }, parseXaml(W('<Button Margin="0"/>'), 1), () => 'hint')[0]?.unnecessary, true));
t('powersave', 'low power skips emptyText/gridOverlap/expanded but keeps virtualization', () => {
  const doc = parseXaml(W(`<ScrollViewer><ListBox ${LB}/><TextBlock/></ScrollViewer>`), 1);
  const on = inspectionDiagnostics({ cat }, doc, () => 'hint').map((d) => d.code);
  const low = inspectionDiagnostics({ cat }, doc, () => 'hint', true).map((d) => d.code);
  return all(ok(on.includes('xaml.emptyText'), 'emptyText normally'), ok(!low.includes('xaml.emptyText'), 'emptyText off in power save'), ok(low.includes('xaml.virtualizationKiller'), 'virtualization kept'));
});
t('service', 'diagnoseDocument carries the inspections (settings default)', () => {
  const d = diagnoseDocument(cat, parseXaml(W(`<ScrollViewer><ListBox ${LB}/></ScrollViewer>`), 1), DEFAULT_SETTINGS, true);
  return eq(d.filter((x) => x.code === 'xaml.virtualizationKiller').map((x) => x.severity), ['warning']);
});
t('service', 'settings.inspections overrides apply in diagnoseDocument', () => {
  const d = diagnoseDocument(cat, parseXaml(W(`<ScrollViewer><ListBox ${LB}/></ScrollViewer>`), 1), { ...DEFAULT_SETTINGS, inspections: { virtualization: 'off' } }, true);
  return eq(d.some((x) => x.code === 'xaml.virtualizationKiller'), false);
});

// ---------------- 6. zero false positives on every shipped fixture
const PRECISE: InspectionId[] = ['virtualization', 'redundantAttribute', 'simplifyThickness', 'emptyText', 'gridOverlap', 'duplicateSetter', 'basedOnCycle'];
const corpus: [string, string][] = [];
for (const f of FIXTURES) if (f.id !== 'broken') corpus.push([`fixture:${f.id}`, f.text]);
corpus.push(['MainWindow', MAIN_WINDOW_XAML]);
for (const [k, v] of Object.entries(WPF_SAMPLE_FILES)) if (k.endsWith('.xaml')) corpus.push([`sample:${k}`, v]);
const tdir = 'src/features/project/templates/text';
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.includes('.xaml') ? [`${d}/${e.name}`] : []));
for (const f of walk(tdir)) corpus.push([`template:${f.slice(tdir.length + 1)}`, readFileSync(f, 'utf8').replace(/\$\w+\$|\{\{[^}]*\}\}|\$\{[^}]*\}/g, 'X')]);
t('corpus', `corpus is non-trivial (${corpus.length} documents)`, () => ok(corpus.length >= 12, '>= 12 docs'));
for (const [name, text] of corpus) {
  t('corpus', `no false positives: ${name}`, () => {
    const hits = findInspections({ cat }, parseXaml(text, 1), new Set(PRECISE)).map((f) => `${f.id}@${f.range.start}:${f.message.slice(0, 70)}`);
    if (process.env.W5_PROBE && hits.length) console.log(name, hits);
    return hits.length ? hits.join(' | ') : null;
  });
}
t('corpus', 'structural hints (redundantContainer) on the corpus are all real single-child containers', () => {
  const bad: string[] = [];
  for (const [name, text] of corpus) {
    const doc = parseXaml(text, 1);
    for (const f of findInspections({ cat }, doc, new Set<InspectionId>(['redundantContainer']))) if (f.el.children.length !== 1 || f.el.attributes.length) bad.push(`${name}:${f.el.name.local}`);
  }
  return bad.length ? bad.join(',') : null;
});

// ---------------- 7. fixes (Alt+Enter)
const io: RefIO = { ask: async (o) => o.initial, pick: async (_t, items) => items[0].value };
const mk = (src: string): RefCtx => {
  const i = src.indexOf('|');
  const text = src.slice(0, i) + src.slice(i + 1);
  return { path: '/p/A.xaml', text, doc: parseXaml(text, 1), start: i, end: i, eol: '\n', unit: '    ', settings: DEFAULT_REF_SETTINGS };
};
async function run(id: string, src: string): Promise<string | null> {
  const ctx = mk(src);
  const a = actionById(id);
  if (!a || !a.available(ctx)) return null;
  const plan = await a.plan(ctx, io);
  return plan && plan.changes.length ? applyChanges(ctx.text, plan.changes) : null;
}
const fixes: [string, string, string, string, string][] = [
  ['xaml.fix.removeRedundantAttribute', 'redundant Margin', '<Button |Margin="0" Content="a"/>', '<Button Content="a"/>', ''],
  ['xaml.fix.removeRedundantAttribute', 'redundant Grid.Row', '<Grid><Button Content="a" Grid.Row="0|"/></Grid>', '<Grid><Button Content="a"/></Grid>', ''],
  ['xaml.fix.simplifyThickness', 'thickness', '<Button Margin="|5,5,5,5"/>', '<Button Margin="5"/>', ''],
  ['xaml.fix.removeRedundantContainer', 'remove Border', '<StackPanel>\n    <|Border>\n        <Button Content="a"/>\n    </Border>\n    <TextBlock Text="x"/>\n</StackPanel>', '<StackPanel>\n    <Button Content="a"/>\n    <TextBlock Text="x"/>\n</StackPanel>', ''],
  ['xaml.fix.restoreVirtualization', 'CanContentScroll', `<ListBox ${LB} |ScrollViewer.CanContentScroll="False"/>`, `<ListBox ${LB}/>`, ''],
  ['xaml.fix.removeWrappingScrollViewer', 'unwrap ScrollViewer', `<ScrollViewer>\n    <|ListBox ${LB}/>\n</ScrollViewer>`, `<ListBox ${LB}/>`, ''],
  ['xaml.fix.useVirtualizingStackPanel', 'ItemsPanel', `<ListBox ${LB}><ListBox.ItemsPanel><ItemsPanelTemplate><|StackPanel></StackPanel></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>`, `<ListBox ${LB}><ListBox.ItemsPanel><ItemsPanelTemplate><VirtualizingStackPanel></VirtualizingStackPanel></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>`, ''],
  ['xaml.fix.removeDuplicateName', 'Name + x:Name', '<Button x:Name="a" |Name="a"/>', '<Button x:Name="a"/>', ''],
  ['xaml.fix.removeDuplicateSetter', 'duplicate setter', '<Style TargetType="Button">\n    <|Setter Property="Margin" Value="1"/>\n    <Setter Property="Margin" Value="2"/>\n</Style>', '<Style TargetType="Button">\n    <Setter Property="Margin" Value="2"/>\n</Style>', ''],
  ['xaml.fix.removeEmptyText', 'empty TextBlock', '<StackPanel>\n    <|TextBlock/>\n    <Button/>\n</StackPanel>', '<StackPanel>\n    <Button/>\n</StackPanel>', ''],
  ['xaml.collapseEmptyElement', 'collapse', '<|Button Content="a"></Button>', '<Button Content="a" />', ''],
  ['xaml.expandSelfClosingElement', 'expand', '<|Button Content="a" />', '<Button Content="a"></Button>', ''],
  ['xaml.binding.setTwoWay', 'TwoWay (path)', '<TextBox Text="{Binding |Name}"/>', '<TextBox Text="{Binding Name, Mode=TwoWay}"/>', ''],
  ['xaml.binding.setTwoWay', 'TwoWay (empty binding)', '<TextBox Text="{Binding| }"/>', '<TextBox Text="{Binding Mode=TwoWay}"/>', ''],
  ['xaml.binding.addStringFormat', 'StringFormat', '<TextBlock Text="{Binding |Price}"/>', '<TextBlock Text="{Binding Price, StringFormat={}{0}}"/>', ''],
  ['xaml.binding.addFallbackValue', 'FallbackValue', '<TextBlock Text="{Binding |Price, Mode=OneWay}"/>', "<TextBlock Text=\"{Binding Price, Mode=OneWay, FallbackValue=''}\"/>", ''],
  ['xaml.binding.addTargetNullValue', 'TargetNullValue', '<TextBlock Text="{Binding |Price}"/>', "<TextBlock Text=\"{Binding Price, TargetNullValue=''}\"/>", ''],
  ['xaml.convertClickToCommand', 'Click → Command (no VM known)', '<Button Content="Save" |Click="OnSave_Click"/>', '<Button Content="Save" Command="{Binding SaveCommand}"/>', ''],
];
const unavailable: [string, string, string][] = [
  ['xaml.fix.removeRedundantAttribute', 'non-default Margin', '<Button |Margin="1"/>'], ['xaml.fix.removeRedundantContainer', 'container with 2 children', '<|Grid><Button/><Button/></Grid>'],
  ['xaml.fix.restoreVirtualization', 'CanContentScroll=True', `<ListBox ${LB} |ScrollViewer.CanContentScroll="True"/>`], ['xaml.fix.removeDuplicateName', 'only x:Name', '<Button |x:Name="a"/>'],
  ['xaml.binding.setTwoWay', 'already has Mode', '<TextBox Text="{Binding |Name, Mode=OneWay}"/>'], ['xaml.binding.setTwoWay', 'not a binding', '<TextBox Text="|abc"/>'],
  ['xaml.convertClickToCommand', 'already has Command', '<Button Command="{Binding X}" |Click="OnX"/>'], ['xaml.convertClickToCommand', 'Click on a non-button', '<Border |Click="OnX"/>'],
  ['xaml.collapseEmptyElement', 'element with content', '<|Button>a</Button>'], ['xaml.expandSelfClosingElement', 'caret in end tag text', '<Grid><Button/>|</Grid>'],
];
for (const [id, name, src, expect] of fixes) {
  t('fix', `${id.split('.').pop()}: ${name}`, () => {
    // async result checked after the loop
    return null;
  });
  results.pop();
  pending.push(run(id, W(src)).then((out) => results.push({ g: 'fix', n: `${id.split('.').pop()}: ${name}`, err: eq(out, W(expect), 'result') })));
}
for (const [id, name, src] of unavailable) pending.push(run(id, W(src)).then((out) => results.push({ g: 'fix', n: `not offered: ${id.split('.').pop()} (${name})`, err: out === null ? null : `unexpectedly offered → ${out}` })));
t('fix', 'commandNameFor derives names', () => eq(['OnSave_Click', 'Save', 'btnOk_Click', 'OnRefreshClicked', 'Click'].map(commandNameFor), ['SaveCommand', 'SaveCommand', 'BtnOkCommand', 'RefreshCommand', 'ExecuteCommand']));
t('fix', 'all W5 action ids are unique and registered', () => {
  const ids = REFACTOR_ACTIONS.map((a) => a.id);
  return all(eq(new Set(ids).size, ids.length, 'unique ids'), ok(ids.includes('xaml.createViewModelCommand') && ids.includes('xaml.fix.deleteUnusedResource'), 'registered'));
});
await Promise.all(pending);
finish('W5 inspections');
