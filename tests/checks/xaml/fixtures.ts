import { APP_XAML, MAIN_WINDOW_XAML, STYLES_XAML } from '../../fixtures/xamlSamples';

export interface Fixture {
  id: string;
  label: string;
  text: string;
}

export const MATERIAL_CATALOG_JSON = JSON.stringify({
  name: 'MaterialDesignLite (sample)',
  xmlns: { md: 'http://materialdesigninxaml.net/winfx/xaml/themes' },
  types: [
    { name: 'Card', ns: 'http://materialdesigninxaml.net/winfx/xaml/themes', base: 'ContentControl', kind: 'control', doc: 'A card surface with elevation.', props: { UniformCornerRadius: { type: 'double', kind: 'double', doc: 'Corner radius of all corners.' }, Elevation: { type: 'string', values: ['Dp0', 'Dp1', 'Dp2', 'Dp4', 'Dp8'] } } },
    { name: 'HintAssist', ns: 'http://materialdesigninxaml.net/winfx/xaml/themes', kind: 'other', isAbstract: true, props: { Hint: { type: 'string', attached: true, kind: 'string', doc: 'Floating hint text.' }, IsFloating: { type: 'bool', attached: true, kind: 'bool' } } },
    { name: 'PackIcon', ns: 'http://materialdesigninxaml.net/winfx/xaml/themes', base: 'FrameworkElement', kind: 'control', props: { Kind: { type: 'string', values: ['Home', 'Account', 'Settings'] } } },
  ],
});

export const MATERIAL_USAGE = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:md="http://materialdesigninxaml.net/winfx/xaml/themes">
    <md:Card UniformCornerRadius="8" Elevation="Dp2">
        <TextBox md:HintAssist.Hint="نام کاربری" md:HintAssist.IsFloating="True" />
    </md:Card>
</Window>
`;

export const BROKEN = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Broken" Width="abc" Height="300" Width="400">
    <Grid>
        <Grid.RowDefinitions>
            <RowDefinition />
        </Grid.RowDefinitions>
        <Button Content="Save" Grid.Row="3" HorizontalAlignment="Middle" x:Name="b1" />
        <Button Content=Cancel x:Name="b1">
        <TextBlock Text="a &bad; b" Foo="1" />
        </Border>
        <
        <StackPanel
    </Grid>
`;

export const PERSIAN = `<UserControl xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" FlowDirection="RightToLeft">
    <StackPanel>
        <TextBlock Text="سلام دنیا؛ می‌خواهم خانه‌ها را ببینم" ToolTip="راهنما" />
        <TextBox x:Name="جستجو" Text="{Binding عبارت}" />
        <Button Content="ارسال ۱۲۳" />
    </StackPanel>
</UserControl>
`;

export const FIXTURES: Fixture[] = [
  { id: 'main', label: 'Valid — MainWindow.xaml', text: MAIN_WINDOW_XAML },
  { id: 'styles', label: 'Valid — Styles.xaml', text: STYLES_XAML },
  { id: 'app', label: 'Valid — App.xaml', text: APP_XAML },
  { id: 'broken', label: 'Broken (every recovery case)', text: BROKEN },
  { id: 'persian', label: 'Persian text / ZWNJ names', text: PERSIAN },
  { id: 'material', label: 'Third-party catalog sample (needs MATERIAL_CATALOG_JSON)', text: MATERIAL_USAGE },
  { id: 'avalonia', label: 'Avalonia root (generic mode)', text: '<Window xmlns="https://github.com/avaloniaui" Title="x"><Button Foo="1"/></Window>\n' },
];

/** A valid document of about `lines` lines made of repeated, uniquely named blocks. */
export function bigValidDocument(lines: number): string {
  const block = (i: number): string => `        <Border Margin="4" Padding="6" CornerRadius="4" BorderBrush="Gray" BorderThickness="1">
            <StackPanel Orientation="Horizontal">
                <TextBlock x:Name="Label${i}" Text="{Binding Items[${i % 7}].Name}" Margin="0,0,8,0" />
                <TextBox x:Name="Edit${i}" Width="120" Text="{Binding Value, Mode=TwoWay}" />
                <Button Content="OK ${i}" Click="OnClick" Grid.Row="0" />
            </StackPanel>
        </Border>
`;
  const head = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"\n        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" Title="Big">\n    <StackPanel>\n`;
  const per = block(0).split('\n').length - 1;
  let out = head;
  for (let i = 0; i < Math.max(1, Math.floor(lines / per)); i++) out += block(i);
  return `${out}    </StackPanel>\n</Window>\n`;
}
