/** Fixture corpus shared by the formatter checks, the refactoring checks and the dev routes (#/dev/xaml-format, #/dev/xaml-colors). */
export interface Fixture {
  name: string;
  text: string;
  /** Substrings that must survive formatting byte for byte. */
  keep?: string[];
}

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';

export const FORMAT_FIXTURES: Fixture[] = [
  {
    name: 'messy window',
    text: `<Window ${NS} x:Class="Demo.MainWindow" Title="Demo" Height="450" Width="800">
<Grid   Margin="8"    Background="White"   x:Name="Root"   Grid.Row="1">
<Button Click="OnClick" Content="Save" Width="80" Margin="4" x:Name="SaveButton" IsEnabled="{Binding CanSave,Mode=TwoWay}"></Button>



<TextBox Text="{Binding Path=Name,UpdateSourceTrigger=PropertyChanged}"/>
</Grid>
</Window>
`,
  },
  {
    name: 'comments and CDATA',
    text: `<!-- header comment -->
<ResourceDictionary ${NS}>
  <!-- first -->
  <SolidColorBrush x:Key="A" Color="Red" /> <!-- trailing -->
  <Style x:Key="S" TargetType="Button"><!-- inside -->
    <Setter Property="Margin" Value="4"/>
    <!--
       multi
         line
    -->
  </Style>
  <x:String x:Key="Code"><![CDATA[ if (a < b) { } ]]></x:String>
</ResourceDictionary>
`,
    keep: ['<![CDATA[ if (a < b) { } ]]>', '       multi\n         line'],
  },
  {
    name: 'mixed content and Persian text',
    text: `<StackPanel ${NS}>
<TextBlock>سلام   دنیا <Run FontWeight="Bold" Text="متن  پررنگ"/>  و ادامه   متن</TextBlock>
<TextBlock xml:space="preserve">  keep   these   spaces  </TextBlock>
<TextBlock Text="کتاب‌ها" ToolTip="نیم‌فاصله"/>
<Label>
   multi line
   label
</Label>
</StackPanel>
`,
    keep: ['سلام   دنیا ', 'متن  پررنگ', '  و ادامه   متن', '  keep   these   spaces  ', 'کتاب‌ها', 'نیم‌فاصله', '\n   multi line\n   label\n'],
  },
  {
    name: 'deep nesting and markup extensions',
    text: `<Grid ${NS}>
<Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="*"></RowDefinition></Grid.RowDefinitions>
<Border Padding="4"><Border.Child><StackPanel><StackPanel><StackPanel><StackPanel>
<TextBlock Text="{Binding StringFormat='{}{0:N2}, units', Path=Total}" Foreground="{StaticResource  PrimaryBrush }"/>
<ListBox ItemsSource="{Binding Items}"><ListBox.ItemTemplate><DataTemplate><TextBlock Text="{Binding Name}"/></DataTemplate></ListBox.ItemTemplate></ListBox>
</StackPanel></StackPanel></StackPanel></StackPanel></Border.Child></Border>
</Grid>`,
    keep: ["'{}{0:N2}, units'"],
  },
  {
    name: 'prolog and CRLF',
    text: `<?xml version="1.0" encoding="utf-8"?>\r\n<Page ${NS}>\r\n<Grid>\r\n\r\n\r\n<Button Content="A"></Button>\r\n</Grid>\r\n</Page>\r\n`,
  },
  {
    name: 'long attribute list and Setters',
    text: `<Style ${NS} TargetType="Button" x:Key="Fancy"><Setter Property="Background" Value="#FF3366"/><Setter Property="Foreground" Value="White"/><Style.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter Property="Background" Value="#80FF0000"/></Trigger></Style.Triggers></Style>`,
  },
];

export const COLOR_SAMPLE = `<Grid ${NS}>
  <Rectangle Fill="#80FF0000" Stroke="Red" />
  <Border Background="#0F0" BorderBrush="#8F00" />
  <SolidColorBrush Color="#FF336699" />
  <Setter Property="Foreground" Value="CornflowerBlue" />
  <TextBlock Text="#FF0000" Name="notAColor" />
</Grid>`;
