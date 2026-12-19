using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Threading;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Rendering;

namespace XamlPreviewHost.Host;

/// <summary>
/// --selftest: renders a built-in sample (events, x:Class, d: attributes, Persian text, an unknown custom control,
/// a missing resource) to selftest.png and prints the JSON result. Lets the owner verify the host without the editor.
/// The same JSON is also written to selftest.json because a WinExe may not own a console.
/// </summary>
internal static class SelfTest
{
    [DllImport("kernel32.dll")]
    private static extern bool AttachConsole(int processId);

    private const string Sample = """
        <Window x:Class="Demo.MainWindow"
                xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
                xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
                xmlns:d="http://schemas.microsoft.com/expression/blend/2008"
                xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
                xmlns:local="clr-namespace:Demo.Controls"
                mc:Ignorable="d" Title="Kekenik XAML Preview" Width="520" Height="340"
                Loaded="Window_Loaded">
            <Window.Resources>
                <SolidColorBrush x:Key="Accent" Color="#FF3B82F6"/>
                <Style TargetType="Button">
                    <Setter Property="Padding" Value="14,6"/>
                    <EventSetter Event="Click" Handler="AnyButton_Click"/>
                </Style>
            </Window.Resources>
            <Grid Margin="16">
                <Grid.RowDefinitions>
                    <RowDefinition Height="Auto"/>
                    <RowDefinition Height="*"/>
                    <RowDefinition Height="Auto"/>
                </Grid.RowDefinitions>
                <TextBlock Text="Real WPF rendering" FontSize="22" FontWeight="SemiBold" Foreground="{StaticResource Accent}"/>
                <StackPanel Grid.Row="1" Margin="0,12">
                    <TextBlock d:Text="Design-time only text (promoted)" Margin="0,0,0,6"/>
                    <TextBlock FlowDirection="RightToLeft" FontSize="16" Text="سلام دنیا — پیش‌نمایش XAML"/>
                    <Border Margin="0,10" Padding="10" CornerRadius="6" Background="{StaticResource MissingBrush}" BorderBrush="Gray" BorderThickness="1">
                        <TextBlock Text="Border with a missing resource (warning, not a crash)"/>
                    </Border>
                    <local:FancyGauge Width="160" Height="28" HorizontalAlignment="Left"/>
                </StackPanel>
                <StackPanel Grid.Row="2" Orientation="Horizontal" HorizontalAlignment="Right">
                    <Button Content="OK" Click="Ok_Click" Margin="0,0,8,0"/>
                    <Button Content="Cancel" Click="Cancel_Click"/>
                </StackPanel>
            </Grid>
        </Window>
        """;

    public static void Begin(Application app, string[] args)
    {
        app.Dispatcher.BeginInvoke(DispatcherPriority.Normal, new Action(() =>
        {
            int code = 1;
            try { code = Run(args); }
            catch (Exception e) { Emit("selftest crashed: " + e); }
            app.Shutdown(code);
        }));
    }

    private static int Run(string[] args)
    {
        string dir = Environment.CurrentDirectory;
        int oi = Array.FindIndex(args, a => string.Equals(a, "--out", StringComparison.OrdinalIgnoreCase));
        if (oi >= 0 && oi + 1 < args.Length) dir = args[oi + 1];
        try { Directory.CreateDirectory(dir); } catch { dir = Path.GetTempPath(); }

        var req = new Request
        {
            Type = "render", Id = 1, XamlText = Sample, Dpi = 96, Background = "checker",
            Options = new RenderOptions { PngInlineLimitKb = 1_000_000, TempDir = dir },
        };

        using var renderer = new Renderer();
        Response r = renderer.Render(req, () => false);

        string pngPath = Path.Combine(dir, "selftest.png");
        bool wrote = false;
        if (!string.IsNullOrEmpty(r.PngBase64))
        {
            File.WriteAllBytes(pngPath, Convert.FromBase64String(r.PngBase64));
            r.PngBase64 = null;
            r.PngPath = pngPath;
            wrote = true;
        }
        else if (!string.IsNullOrEmpty(r.PngPath))
        {
            wrote = true;
            pngPath = r.PngPath;
        }

        string json = Json.SerializeIndented(r);
        try { File.WriteAllText(Path.Combine(dir, "selftest.json"), json, new UTF8Encoding(false)); } catch { /* ignore */ }
        Emit(json + Environment.NewLine + (r.Ok && wrote ? "SELFTEST OK -> " + pngPath : "SELFTEST FAILED"));
        return r.Ok && wrote ? 0 : 1;
    }

    private static void Emit(string text)
    {
        try
        {
            AttachConsole(-1); // ATTACH_PARENT_PROCESS: print into the console that started us (WinExe has none)
            using var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
            o.WriteLine(text);
        }
        catch
        {
            // no console: selftest.json still has the result
        }
    }
}
