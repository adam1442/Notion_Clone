/** Hand-written edge fixtures for the typing harness (every one is well-formed XML). */
export interface EdgeFixture {
  id: string;
  text: string;
}

const P = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';

const deep = (n: number): string => `${'<Border>'.repeat(n)}<TextBlock Text="leaf"/>${'</Border>'.repeat(n)}`;
const wide = (n: number): string => Array.from({ length: n }, (_, i) => `  <Button x:Name="b${i}" Content="Item ${i}" Margin="${i % 7}"/>`).join('\n');

export const EDGE_FIXTURES: EdgeFixture[] = [
  { id: 'empty-element', text: '<Grid></Grid>' },
  { id: 'self-closing-root', text: `<Button ${P} Content="x" />` },
  { id: 'simple-nested', text: `<Window ${P}>\n  <Grid>\n    <Button Content="OK"/>\n  </Grid>\n</Window>\n` },
  { id: 'prefixed-names', text: `<Window ${P} xmlns:local="clr-namespace:App">\n  <local:Foo Bar="1">\n    <local:Foo.Child>\n      <local:Baz/>\n    </local:Foo.Child>\n  </local:Foo>\n</Window>` },
  { id: 'property-elements', text: `<Grid ${P}>\n  <Grid.RowDefinitions>\n    <RowDefinition Height="Auto"/>\n    <RowDefinition Height="*"/>\n  </Grid.RowDefinitions>\n  <Grid.ColumnDefinitions>\n    <ColumnDefinition/>\n  </Grid.ColumnDefinitions>\n</Grid>` },
  { id: 'generic-typeargs', text: `<Page ${P} xmlns:s="clr-namespace:System.Collections.Generic">\n  <s:List x:TypeArguments="x:String">\n    <x:String>a</x:String>\n    <x:String>b</x:String>\n  </s:List>\n</Page>` },
  { id: 'comments', text: `<Grid ${P}>\n  <!-- <Button> not real </Button> -->\n  <Button/>\n  <!--\n  multi\n  line </Grid>\n  -->\n</Grid>` },
  { id: 'cdata', text: `<TextBlock ${P}><![CDATA[ <b>bold</b> > / = ]]></TextBlock>` },
  { id: 'markup-extensions', text: `<StackPanel ${P}>\n  <TextBox Text="{Binding Path=Name, Mode=TwoWay, UpdateSourceTrigger=PropertyChanged}"/>\n  <Button Style="{StaticResource {x:Type Button}}" Content="{Binding Items[0].Title}"/>\n  <TextBlock Text="{x:Static local:Res.Title}" Tag="{}{literal}"/>\n</StackPanel>` },
  { id: 'persian-zwnj', text: `<StackPanel ${P} FlowDirection="RightToLeft">\n  <TextBlock Text="سلام دنیا، می‌خواهم نرم‌افزار بنویسم"/>\n  <Button Content="ذخیره‌سازی"></Button>\n  <TextBlock>متن فارسی با نیم‌فاصله</TextBlock>\n</StackPanel>` },
  { id: 'persian-names', text: `<Root><مورد نام="الف"><زیر/></مورد></Root>` },
  { id: 'tabs', text: `<Grid ${P}>\n\t<StackPanel>\n\t\t<Button\n\t\t\tContent="a"\n\t\t\tWidth="3"/>\n\t</StackPanel>\n</Grid>` },
  { id: 'multi-line-attrs', text: `<Button ${P}\n        Content="Hello"\n        Width="100"\n        Height="30">\n  <Button.ToolTip>\n    <ToolTip Content="tip"/>\n  </Button.ToolTip>\n</Button>` },
  { id: 'attribute-single-quotes', text: `<Grid ${P}><TextBox Text='{Binding Path="a"}' ToolTip='it"s'/></Grid>` },
  { id: 'entities', text: `<TextBlock ${P} Text="a &amp; b &lt; c &gt; d &quot;q&quot;">x &amp; y</TextBlock>` },
  { id: 'deep-12', text: `<Grid ${P}>${deep(12)}</Grid>` },
  { id: 'deep-40', text: `<Grid ${P}>\n${deep(40)}\n</Grid>` },
  { id: 'wide-60', text: `<StackPanel ${P}>\n${wide(60)}\n</StackPanel>` },
  { id: 'same-name-nesting', text: `<Grid ${P}><Grid><Grid><Grid/></Grid><Grid></Grid></Grid></Grid>` },
  { id: 'adjacent-siblings', text: `<A><B></B><B></B><B/><C><B></B></C></A>` },
  { id: 'text-content', text: `<TextBlock ${P}>Hello <Run FontWeight="Bold">world</Run> and <Hyperlink NavigateUri="http://a.b/c?d=1&amp;e=2">link</Hyperlink>.</TextBlock>` },
  { id: 'dashes-dots', text: `<my-ns:Fancy-Control.Content ${P.replace('xmlns:x', 'xmlns:my-ns="a" xmlns:x')}><x:Null/></my-ns:Fancy-Control.Content>` },
  { id: 'resources', text: `<ResourceDictionary ${P}>\n  <Style x:Key="S" TargetType="Button">\n    <Setter Property="Background" Value="Red"/>\n    <Style.Triggers>\n      <Trigger Property="IsMouseOver" Value="True">\n        <Setter Property="Foreground" Value="White"/>\n      </Trigger>\n    </Style.Triggers>\n  </Style>\n  <DataTemplate x:Key="T"><TextBlock Text="{Binding}"/></DataTemplate>\n</ResourceDictionary>` },
  { id: 'control-template', text: `<ControlTemplate ${P} TargetType="Button">\n  <Border Background="{TemplateBinding Background}" CornerRadius="4">\n    <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>\n  </Border>\n</ControlTemplate>` },
  { id: 'xml-decl-comment-first', text: `<?xml version="1.0" encoding="utf-8"?>\n<!-- header -->\n<Grid ${P}>\n  <Button/>\n</Grid>` },
  { id: 'blank-lines', text: `<Grid ${P}>\n\n\n  <Button/>\n\n  <Button>\n\n  </Button>\n\n</Grid>\n\n` },
  { id: 'trailing-spaces', text: `<Grid ${P}>   \n  <Button  Content="a"   Width="2"  />   \n</Grid>   ` },
  { id: 'attribute-gt-in-value', text: `<Grid ${P}><TextBlock Text="a &gt; b" Tag="x > y"/><Button Content="1 > 0"></Button></Grid>` },
  { id: 'slash-in-values', text: `<Grid ${P}><Image Source="/Assets/a/b.png"/><Button Tag="a/b/"></Button></Grid>` },
  { id: 'equals-in-values', text: `<Grid ${P}><TextBox Text="{Binding A, ConverterParameter='x=y'}" Tag="a=b=c"/></Grid>` },
  { id: 'long-names', text: `<Root><Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.Bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb Cccccccccccccccccc="1"><D/></Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.Bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb></Root>` },
  { id: 'single-char-names', text: `<A><B><C x="1"/></B><D>t</D></A>` },
  { id: 'name-prefix-shared', text: `<Grid><GridView/><Grid.Row><GridViewColumn></GridViewColumn></Grid.Row></Grid>` },
  { id: 'attached-props-everywhere', text: `<Grid ${P}><Button Grid.Row="1" Grid.Column="2" Canvas.Left="3" DockPanel.Dock="Top"/><TextBlock Grid.RowSpan="2"/></Grid>` },
  { id: 'inline-everything', text: `<A x="1"><B y="2">t<C z="3"/>u</B></A>` },
  { id: 'mixed-quotes-lines', text: `<Grid\n  ${P}\n>\n  <Button\n    Content='a'\n    Tag="b"\n  >\n  </Button>\n</Grid>` },
  { id: 'preserve-space', text: `<TextBlock ${P} xml:space="preserve">  a  <Run> b </Run>  </TextBlock>` },
  { id: 'many-namespaces', text: `<Window ${P} xmlns:d="http://schemas.microsoft.com/expression/blend/2008" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="d" d:DesignWidth="800">\n  <d:Foo/>\n</Window>` },
  { id: 'emoji-in-text', text: `<TextBlock ${P} Text="🙂 ok">🙂 <Run>😀</Run></TextBlock>` },
  { id: 'rtl-attr-values', text: `<Grid ${P}><TextBox Text="مقدار = ۱۲۳ و {Binding نام}"/></Grid>` },
  { id: 'vsm', text: `<Grid ${P}>\n  <VisualStateManager.VisualStateGroups>\n    <VisualStateGroup x:Name="g">\n      <VisualState x:Name="a"><Storyboard><DoubleAnimation Storyboard.TargetName="t" Storyboard.TargetProperty="Opacity" To="0"/></Storyboard></VisualState>\n    </VisualStateGroup>\n  </VisualStateManager.VisualStateGroups>\n</Grid>` },
  { id: 'event-handlers', text: `<Button ${P} Click="OnClick" PreviewMouseDown="Btn_PreviewMouseDown"></Button>` },
  { id: 'datatrigger-multi', text: `<Style ${P} TargetType="TextBlock">\n  <Style.Triggers>\n    <MultiDataTrigger>\n      <MultiDataTrigger.Conditions>\n        <Condition Binding="{Binding A}" Value="1"/>\n        <Condition Binding="{Binding B}" Value="2"/>\n      </MultiDataTrigger.Conditions>\n      <Setter Property="Text" Value="both"/>\n    </MultiDataTrigger>\n  </Style.Triggers>\n</Style>` },
];

/** A document of roughly `kb` kilobytes made of valid, varied XAML. */
export function bigDocument(kb: number): string {
  const row = (i: number): string => `    <Border Padding="${i % 9}" Background="{DynamicResource Surface${i % 5}}">\n      <StackPanel Orientation="Horizontal">\n        <TextBlock Text="{Binding Items[${i}].Title}" Grid.Row="${i % 4}"/>\n        <Button Content="Run ${i}" Command="{Binding RunCommand}" CommandParameter="${i}"></Button>\n      </StackPanel>\n    </Border>\n`;
  let out = '<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">\n  <StackPanel>\n';
  let i = 0;
  while (out.length < kb * 1024) out += row(i++);
  return `${out}  </StackPanel>\n</Window>\n`;
}
