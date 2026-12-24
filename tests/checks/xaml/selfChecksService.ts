import { APP_XAML, MAIN_WINDOW_XAML, STYLES_XAML } from '../../fixtures/xamlSamples';
import { buildCatalog, validateCatalogFile } from '@/features/xaml/catalog';
import { CORE } from '@/features/xaml/catalog/data/core';
import { CONTROLS } from '@/features/xaml/catalog/data/controls';
import { GRAPHICS } from '@/features/xaml/catalog/data/graphics';
import { EXTRA } from '@/features/xaml/catalog/data/extra';
import { MODERN } from '@/features/xaml/catalog/data/modern';
import { STYLING } from '@/features/xaml/catalog/data/styling';
import { MOTION } from '@/features/xaml/catalog/data/motion';
import { DIRECTIVES, XAML_TYPES } from '@/features/xaml/catalog/data/ext';
import { createXamlLanguageService, completionContributors, DEFAULT_SETTINGS, type XamlSettings } from '@/features/xaml/service';
import { BROKEN, FIXTURES, MATERIAL_CATALOG_JSON, MATERIAL_USAGE, PERSIAN, bigValidDocument } from './fixtures';
import { caret, eq, first, truthy, type Report } from './checkKit';

export const makeCatalog = () => buildCatalog([CORE, CONTROLS, GRAPHICS, STYLING, MOTION, EXTRA, MODERN], XAML_TYPES, DIRECTIVES);
export const makeService = (over: Partial<XamlSettings> = {}) => createXamlLanguageService({ catalog: makeCatalog(), settings: () => ({ ...DEFAULT_SETTINGS, ...over }) });

const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const win = (body: string, extra = ''): string => `<Window xmlns="${P}" xmlns:x="${X}"${extra}>\n${body}`;

export function runServiceChecks(report: Report): { catalogTypes: number } {
  const svc = makeService();
  const labels = (src: string, p = true): string[] => {
    const { text, offset } = caret(p && !src.startsWith('<Window') ? win(src) : src);
    return svc.complete(svc.parse(text, 1), offset).map((e) => e.label);
  };
  const catalogTypes = svc.catalog.typeCount;
  report('catalog', `built-in catalog size (${catalogTypes} types)`, truthy(catalogTypes > 250, '> 250 types'));
  report('catalog', 'colors/enums present', first(truthy((svc.catalog.enumMembers('Colors')?.length ?? 0) >= 140, '≥140 colors'), truthy(svc.catalog.enumMembers('BindingMode')?.includes('TwoWay'), 'BindingMode.TwoWay')));
  report('catalog', 'inheritance: Button → Control → FrameworkElement', first(truthy(svc.catalog.props(svc.catalog.findType('Button')!).has('Margin'), 'Margin inherited'), truthy(svc.catalog.isSubtypeName('Button', 'UIElement'), 'Button is UIElement')));
  report('catalog', 'every base resolves', (() => {
    const missing: string[] = [];
    for (const t of svc.catalog.allTypes()) if (t.base && !svc.catalog.findType(t.base)) missing.push(`${t.name}:${t.base}`);
    return missing.length ? `unknown bases: ${missing.join(', ')}` : null;
  })());

  const comp: [string, string, string[], string[]][] = [
    ['children of Grid', '<Grid>\n  <|', ['Button', 'StackPanel', 'Grid.RowDefinitions'], []],
    ['attributes of Button', '<Button |', ['Content', 'Click', 'x:Name', 'IsDefault'], ['Grid.Row', 'Canvas.Left']],
    ['attributes of Button inside a Grid (W2: attached props are parent-aware)', '<Grid><Button |', ['Grid.Row', 'Grid.Column', 'Content'], ['DockPanel.Dock', 'Canvas.Left']],
    ['xmlns declarations on the root', `<Window xmlns="${P}" xmlns:x="${X}" |`, ['xmlns:d', 'xmlns:mc', 'xmlns:sys', 'x:Class'], []],
    ['existing attributes excluded', '<Button Width="3" |', ['Height'], ['Width']],
    ['partial attribute', '<Button Con|', ['Content', 'Command'], []],
    ['enum value', '<Button HorizontalAlignment="|"', ['Center', 'Stretch'], []],
    ['bool value', '<Button IsEnabled="|"', ['True', 'False'], []],
    ['brush value', '<Button Background="|"', ['Red', 'Transparent', '#FF'], []],
    ['visibility', '<TextBlock Visibility="|"', ['Collapsed', 'Hidden'], []],
    ['gridlength', '<Grid><Grid.RowDefinitions><RowDefinition Height="|"', ['Auto', '*', '2*'], []],
    ['markup extension names', '<Button Content="{|"', ['Binding', 'StaticResource', 'DynamicResource', 'x:Static', 'x:Type', 'x:Null'], []],
    ['binding parameters', '<Button Content="{Binding |"', ['Path', 'Mode', 'Converter', 'StringFormat', 'ElementName'], []],
    ['binding parameters skip used', '<Button Content="{Binding Path=a, |"', ['Mode'], ['Path']],
    ['binding Mode values', '<Button Content="{Binding Mode=|"', ['TwoWay', 'OneWay', 'OneTime'], []],
    ['UpdateSourceTrigger values', '<Button Content="{Binding UpdateSourceTrigger=|"', ['PropertyChanged', 'LostFocus'], []],
    ['RelativeSource modes', '<Button Content="{Binding RelativeSource={RelativeSource |"', ['Mode', 'AncestorType'], []],
    ['x:Static types', '<Button Content="{x:Static |"', ['Brushes', 'SystemColors', 'ApplicationCommands'], []],
    ['x:Static members', '<Button Background="{x:Static Brushes.|"', ['Brushes.Red'], []],
    ['x:Type names', '<Style TargetType="{x:Type |"', ['Button', 'TextBox'], []],
    ['ElementName from x:Name', '<TextBox x:Name="NameBox"/><Button Content="{Binding ElementName=|"', ['NameBox'], []],
    ['end tag', '<Grid><Button></|', ['Button', 'Grid', 'Window'], []],
    ['xmlns values', '<Grid xmlns:foo="|"', [P, X, 'clr-namespace:System;assembly=mscorlib'], []],
    ['Setter Property from TargetType', '<Style TargetType="Button"><Setter Property="|"', ['Background', 'FontSize', 'Grid.Row'], []],
    ['Setter Value from Property', '<Style TargetType="Button"><Setter Property="HorizontalAlignment" Value="|"', ['Center', 'Right'], []],
    ['after Persian text', '<StackPanel><TextBlock Text="سلام دنیا"/>\n<|', ['TextBox', 'Button'], []],
    ['event attribute detail', `<Window xmlns="${P}" |`, ['Loaded', 'Closing', 'Title', 'WindowStyle'], []],
    ['property elements of Button', '<Button>\n<|', ['Button.Content', 'Button.Resources', 'Button.ToolTip'], []],
  ];
  for (const [name, src, inc, exc] of comp) {
    const got = labels(src);
    const miss = inc.filter((l) => !got.includes(l));
    const bad = exc.filter((l) => got.includes(l));
    report('completion', name, miss.length || bad.length ? `missing [${miss.join(', ')}] unexpected [${bad.join(', ')}] (got ${got.length}: ${got.slice(0, 8).join(', ')}…)` : null);
  }
  {
    const { text, offset } = caret(win('<Grid>\n  <|'));
    const es = svc.complete(svc.parse(text, 1), offset);
    const rank = (l: string): string => es.find((e) => e.label === l)?.sortText ?? '~';
    report('completion', 'ranking: panel children before unrelated types', truthy(rank('Button') < rank('Setter') && rank('TextBlock') < rank('GradientStop'), 'Button < Setter'));
  }
  {
    const { text, offset } = caret('<|');
    const es = svc.complete(svc.parse(text, 1), offset);
    report('completion', 'root element snippets with xmlns', first(truthy(es.some((e) => e.label === 'Window' && e.insertText.includes('xmlns:x')), 'Window snippet'), truthy(es.length <= 300, 'cap')));
  }
  {
    const reg = completionContributors.register({ id: 'test', match: (i) => i.ctx.kind === 'attributeValue', provide: (i) => [{ label: 'ContributedValue', kind: 'value', insertText: 'ContributedValue', sortText: '0', range: i.ctx.kind === 'attributeValue' ? i.ctx.range : { start: 0, end: 0 } }] });
    const got = labels('<Button Content="|"');
    reg.dispose();
    report('completion', 'contributor extension point', first(truthy(got.includes('ContributedValue'), 'contributed'), truthy(!labels('<Button Content="|"').includes('ContributedValue'), 'disposed')));
  }
  report('completion', 'generic mode (Avalonia) returns nothing', eq(labels('<Window xmlns="https://github.com/avaloniaui"><|', false), [], 'labels'));

  // ---- third-party catalog
  const extra = validateCatalogFile(JSON.parse(MATERIAL_CATALOG_JSON), 'sample');
  if (typeof extra === 'string') report('catalog', 'extra catalog validates', extra);
  else {
    svc.catalog.add(extra);
    const md = 'http://materialdesigninxaml.net/winfx/xaml/themes';
    const base = `<Window xmlns="${P}" xmlns:x="${X}" xmlns:md="${md}">\n`;
    const g1 = labels(`${base}<|`, false);
    const g2 = labels(`${base}<TextBox md:|`, false);
    const g3 = labels(`${base}<md:Card Elevation="|"`, false);
    report('catalog', 'extra catalog: elements, attached props, values', first(truthy(g1.includes('md:Card'), 'md:Card'), truthy(g2.includes('md:HintAssist.Hint'), 'md:HintAssist.Hint'), truthy(g3.includes('Dp2'), 'Dp2')));
    const d = svc.diagnose(svc.parse(MATERIAL_USAGE, 1)).filter((x) => x.severity !== 'hint');
    report('diagnostics', 'extra catalog usage has no errors/warnings', eq(d.map((x) => x.message), [], 'diagnostics'));
  }
  report('catalog', 'invalid catalog JSON rejected', truthy(typeof validateCatalogFile({ types: [{ nope: 1 }] }, 'x') === 'string', 'error string'));

  // ---- hover (≥ 30)
  const hov: [string, string][] = [
    ['<Bu|tton/>', 'Button'], ['<Gr|id/>', 'Grid'], ['<Stack|Panel/>', 'StackPanel'], ['<Text|Block/>', 'TextBlock'], ['<Text|Box/>', 'TextBox'], ['<Bor|der/>', 'Border'], ['<Win|dow/>', 'Window'], ['<List|View/>', 'ListView'],
    ['<Data|Grid/>', 'DataGrid'], ['<Combo|Box/>', 'ComboBox'], ['<Check|Box/>', 'CheckBox'], ['<Ima|ge/>', 'Image'], ['<Sli|der/>', 'Slider'], ['<Progress|Bar/>', 'ProgressBar'], ['<Sty|le/>', 'Style'],
    ['<Set|ter/>', 'Setter'], ['<Story|board/>', 'Storyboard'], ['<DoubleAnim|ation/>', 'DoubleAnimation'], ['<ControlTemp|late/>', 'ControlTemplate'], ['<DataTemp|late/>', 'DataTemplate'],
    ['<Button Wid|th="3"/>', 'Width'], ['<Button Mar|gin="3"/>', 'Thickness'], ['<Button Backg|round="Red"/>', 'Brush'], ['<Button HorizontalAlign|ment="Left"/>', 'Left'], ['<TextBlock Te|xt="a"/>', 'Text'],
    ['<Button Con|tent="a"/>', 'Content'], ['<Button IsEna|bled="True"/>', 'IsEnabled'], ['<Button Visib|ility="Hidden"/>', 'Visibility'], ['<Button FontS|ize="3"/>', 'FontSize'], ['<Button Opac|ity="1"/>', 'Opacity'],
    ['<Button Grid.Ro|w="1"/>', 'attached'], ['<Button DockPanel.Do|ck="Top"/>', 'attached'], ['<Button Canvas.Le|ft="1"/>', 'attached'], ['<Button Cli|ck="OnClick"/>', 'event'], ['<Button Load|ed="OnLoaded"/>', 'event'],
    ['<Button x:Na|me="b"/>', 'directive'], ['<ResourceDictionary><Button x:Ke|y="b"/></ResourceDictionary>', 'directive'], ['<Button Content="{Bind|ing Path=a}"/>', 'Binding'], ['<Button Content="{Binding Pa|th=a}"/>', 'Path'],
    ['<Button HorizontalAlignment="Cen|ter"/>', 'HorizontalAlignment.Center'], ['<Button x:Na|me="b"/>', 'x:Name'], ['<Gr|id.RowDefinitions/>', 'Grid'], ['<Grid.RowDef|initions/>', 'RowDefinitions'],
  ];
  let hoverOk = 0;
  for (const [src, expect] of hov) {
    const { text, offset } = caret(win(src));
    const h = svc.hover(svc.parse(text, 1), offset);
    const ok = !!h && h.markdown.includes(expect);
    if (ok) hoverOk++;
    report('hover', src.replace('|', '‸'), ok ? null : `expected "${expect}" in ${JSON.stringify(h?.markdown.slice(0, 80))}`);
  }
  report('hover', `useful docs for ≥ 30 types/properties (${hoverOk}/${hov.length})`, truthy(hoverOk >= 30, '≥ 30'));
  {
    const { text, offset } = caret(win('<Button x:Na|me="b" xmlns:foo="u"/>'));
    report('hover', 'xmlns prefix hover', (() => {
      const { text: t2, offset: o2 } = caret('<Window xmlns="' + P + '" xmlns:x="' + X + '"><Button x|:Name="b"/></Window>');
      const h = svc.hover(svc.parse(t2, 1), o2);
      void text; void offset;
      return truthy(h?.markdown.includes(X), 'URI in hover');
    })());
  }

  // ---- diagnostics
  const dg = (src: string, s: ReturnType<typeof makeService> = svc) => s.diagnose(s.parse(src, 1));
  const diagCases: [string, string, string[], string[]][] = [
    ['invalid enum value', win('<Button HorizontalAlignment="Middle"/></Window>'), ['xaml.invalidValue'], []],
    ['enum is case-insensitive', win('<Button HorizontalAlignment="center"/></Window>'), [], ['xaml.invalidValue']],
    ['invalid Thickness', win('<Button Margin="a,b"/></Window>'), ['xaml.invalidValue'], []],
    ['valid Thickness forms', win('<Button Margin="1"/><Button Margin="1,2"/><Button Margin="1 2 3 4"/><Button Margin="1.5,2,3,4"/></Window>'), [], ['xaml.invalidValue']],
    ['invalid double / Auto allowed', win('<Button Width="abc"/><Button Height="Auto"/></Window>'), ['xaml.invalidValue'], []],
    ['invalid bool', win('<Button IsEnabled="yes"/></Window>'), ['xaml.invalidValue'], []],
    ['invalid GridLength', win('<Grid><Grid.RowDefinitions><RowDefinition Height="x"/><RowDefinition Height="2*"/></Grid.RowDefinitions></Grid></Window>'), ['xaml.invalidValue'], []],
    ['markup values are not validated', win('<Button Width="{Binding W}" IsEnabled="{x:Null}"/></Window>'), [], ['xaml.invalidValue']],
    ['Name + x:Name on one element (MC3024)', win('<Grid x:Name="root" Name="root"><Button x:Name="a"/></Grid></Window>'), ['xaml.nameAndXName'], ['xaml.duplicateName']],
    ['Name on one element, x:Name on another is fine', win('<Grid x:Name="root"><Button Name="a"/></Grid></Window>'), [], ['xaml.nameAndXName']],
    ['duplicate x:Name', win('<Button x:Name="a"/><Button x:Name="a"/></Window>'), ['xaml.duplicateName'], []],
    ['same x:Name in different templates is fine', win('<Window.Resources><ControlTemplate x:Key="a" TargetType="Button"><Border x:Name="Bd"/></ControlTemplate><ControlTemplate x:Key="b" TargetType="Button"><Border x:Name="Bd"/></ControlTemplate></Window.Resources></Window>'), [], ['xaml.duplicateName']],
    ['duplicate x:Key', win('<Window.Resources><SolidColorBrush x:Key="k"/><SolidColorBrush x:Key="k"/></Window.Resources></Window>'), ['xaml.duplicateKey'], []],
    ['Grid.Row beyond definitions', win('<Grid><Grid.RowDefinitions><RowDefinition/><RowDefinition/></Grid.RowDefinitions><Button Grid.Row="2"/></Grid></Window>'), ['xaml.gridIndex'], []],
    ['Grid.Row within definitions', win('<Grid><Grid.RowDefinitions><RowDefinition/><RowDefinition/></Grid.RowDefinitions><Button Grid.Row="1"/></Grid></Window>'), [], ['xaml.gridIndex']],
    ['x:Class not on root', win('<Grid x:Class="A.B"/></Window>'), ['xaml.classNotRoot'], []],
    ['property element on wrong owner', win('<TextBlock><Button.Content>x</Button.Content></TextBlock></Window>'), ['xaml.wrongOwner'], []],
    ['property element on a base type is fine', win('<Button><Control.Template><ControlTemplate/></Control.Template></Button></Window>'), [], ['xaml.wrongOwner']],
    ['unknown element is a hint', win('<Foo/></Window>'), ['xaml.unknownType'], []],
    ['unknown attribute is a hint', win('<Button Foo="1"/></Window>'), ['xaml.unknownAttribute'], []],
    ['unused prefix fades', win('</Window>', ' xmlns:foo="urn:x"'), ['xaml.unusedPrefix'], []],
    ['used prefix in markup is not unused', win('<Button Content="{x:Static foo:Bar.Baz}"/></Window>', ' xmlns:foo="urn:x"'), [], ['xaml.unusedPrefix']],
    ['unbound prefix', win('<foo:Bar/></Window>'), ['xaml.unboundPrefix'], []],
    ['malformed XML always reported', win('<Grid><Button></Grid></Window>'), ['xml.unclosedElement'], []],
    ['Avalonia root: generic, no schema diagnostics', '<Window xmlns="https://github.com/avaloniaui"><Button Foo="1" Width="abc"/></Window>', [], ['xaml.unknownAttribute', 'xaml.invalidValue', 'xaml.unknownType']],
    ['WinUI using: namespace → generic', '<Page xmlns="' + P + '" xmlns:local="using:App"><Button Foo="1"/></Page>', [], ['xaml.unknownAttribute']],
    ['MAUI root → generic', '<ContentPage xmlns="http://schemas.microsoft.com/dotnet/2021/maui"><Foo Bar="1"/></ContentPage>', [], ['xaml.unknownType']],
  ];
  for (const [name, src, inc, exc] of diagCases) {
    const codes = dg(src).map((d) => d.code);
    const miss = inc.filter((c) => !codes.includes(c));
    const bad = exc.filter((c) => codes.includes(c));
    report('diagnostics', name, miss.length || bad.length ? `missing [${miss}] unexpected [${bad}] (got ${codes.join(', ') || 'none'})` : null);
  }
  const off = makeService({ unknownSymbols: 'off' });
  report('diagnostics', 'unknownSymbols=off silences hints', eq(dg(win('<Foo Bar="1"/></Window>'), off).filter((d) => d.code.startsWith('xaml.unknown')).length, 0, 'count'));
  report('diagnostics', 'diagnostics.enabled=false keeps XML errors only', first(eq(dg(win('<Button HorizontalAlignment="Middle"/></Window>'), makeService({ diagnosticsEnabled: false })).length, 0, 'schema'), truthy(dg('<A><B></A>', makeService({ diagnosticsEnabled: false })).length > 0, 'xml errors')));
  report('diagnostics', 'unusedPrefix is "unnecessary" (fades)', truthy(dg(win('</Window>', ' xmlns:foo="urn:x"')).find((d) => d.code === 'xaml.unusedPrefix')?.unnecessary, 'unnecessary flag'));
  for (const [label, text] of [['MainWindow.xaml', MAIN_WINDOW_XAML], ['Styles.xaml', STYLES_XAML], ['App.xaml', APP_XAML], ['Persian fixture', PERSIAN], ['generated 300-line document', bigValidDocument(300)]] as const) {
    const bad = dg(text).filter((d) => d.severity === 'error' || d.severity === 'warning');
    report('diagnostics', `no false positives: ${label} (${text.split('\n').length} lines)`, bad.length ? bad.slice(0, 3).map((d) => `${d.code}: ${d.message}`).join(' | ') : null);
  }
  const brokenErrors = dg(BROKEN).filter((d) => d.severity === 'error').length;
  report('diagnostics', `broken fixture reports errors (${brokenErrors})`, truthy(brokenErrors >= 6, '≥ 6 errors'));
  const many = svc.diagnose(svc.parse(`<A>${'<B x="1" x="2"/>'.repeat(400)}</A>`, 1));
  report('diagnostics', 'capped at 200 markers', truthy(many.length === 200, '200'));

  // ---- structure
  const doc = svc.parse(MAIN_WINDOW_XAML, 1);
  const syms = svc.symbols(doc);
  report('structure', 'document symbols tree', first(eq(syms[0]?.name, 'Window', 'root'), eq(syms[0]?.kind, 'class', 'kind'), truthy(syms[0].children.some((c) => c.name === 'DockPanel'), 'DockPanel child'), truthy(JSON.stringify(syms).includes('PeopleList'), 'x:Name detail')));
  report('structure', 'folding ranges', truthy(svc.folding(doc).length > 15, '> 15 ranges'));
  report('structure', 'folding: comments and regions', eq(svc.folding(svc.parse('<A>\n<!-- region x -->\n<B/>\n<!-- endregion -->\n<!--\nm\n-->\n</A>', 1)).map((f) => f.kind ?? 'el'), ['el', 'region', 'comment'], 'kinds'));
  {
    const { text, offset } = caret(win('<Button Content="He|llo"/></Window>'));
    const chain = svc.selection(svc.parse(text, 1), offset);
    report('structure', 'selection ranges grow (word → value → attribute → tag → element → parents)', truthy(chain.length >= 5 && chain.every((r, i) => i === 0 || (r.start <= chain[i - 1].start && r.end >= chain[i - 1].end)), `≥5 nested ranges, got ${chain.length}`));
  }
  {
    const { text, offset } = caret('<Grid></Gr|id>');
    const r = svc.linkedEditing(svc.parse(text, 1), offset);
    report('structure', 'linked editing of start/end tag', eq(r?.map((x) => text.slice(x.start, x.end)), ['Grid', 'Grid'], 'names'));
    const { text: t2, offset: o2 } = caret('<Grid><Bu|tton/></Grid>');
    report('structure', 'no linked editing for self-closing', eq(svc.linkedEditing(svc.parse(t2, 1), o2), null, 'result'));
  }
  {
    const a = svc.autoClose(svc.parse('<Grid><Button>', 1), 14, '>');
    const b = svc.autoClose(svc.parse('<Grid><Button/>', 1), 15, '>');
    const c = svc.autoClose(svc.parse('<Grid></', 1), 8, '/');
    report('structure', 'auto-close tags', first(eq(a?.text, '</Button>', '>'), eq(a?.caret, 14, 'caret stays'), eq(b, null, 'self-closing'), eq(c?.text, 'Grid>', '</')));
  }
  {
    const t = svc.semanticTokens(svc.parse(win('<Button Grid.Row="1" Click="OnClick" Content="{Binding Path=Name, Mode=TwoWay}" HorizontalAlignment="Center" x:Name="b"/></Window>'), 1));
    const types = new Set(t.map((x) => x.type));
    const need = ['class', 'xamlAttachedProperty', 'event', 'method', 'xamlMarkupExtension', 'property', 'enumMember', 'xamlPrefix', 'variable'];
    report('semantic', 'token classes', need.filter((n) => !types.has(n as never)).length ? `missing ${need.filter((n) => !types.has(n as never)).join(', ')} (got ${Array.from(types).join(', ')})` : null);
    report('semantic', 'tokens are sorted and single-line', truthy(t.every((x, i) => i === 0 || t[i - 1].line < x.line || t[i - 1].start + t[i - 1].length <= x.start), 'ordered'));
  }
  report('fixtures', `${FIXTURES.length} fixtures parse without throwing`, FIXTURES.every((f) => svc.parse(f.text, 1).elements.length >= 0) ? null : 'threw');
  return { catalogTypes };
}
