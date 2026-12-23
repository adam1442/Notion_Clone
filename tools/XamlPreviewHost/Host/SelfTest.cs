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

    private const string GridSample = """
        <Grid xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="300" Height="120"
              ColumnDefinitions="Auto, *, 2*" RowDefinitions='30, *'>
            <Border Grid.Column="0" Width="60" Background="Tomato"/>
            <Border Grid.Column="1" Grid.Row="1" Background="SteelBlue"/>
            <TextBlock Grid.Column="2" Text="third column" FontFamily="Segoe UI, Tahoma"/>
        </Grid>
        """;

    /// <summary>--diagnostics [--font "Name"]...: prints the Preview Diagnostics report (same code as the editor's selfDiagnostics message).</summary>
    public static void BeginDiagnostics(Application app, string[] args)
    {
        app.Dispatcher.BeginInvoke(DispatcherPriority.Normal, new Action(() =>
        {
            int code = 1;
            try
            {
                var fonts = new List<string>();
                for (int i = 0; i + 1 < args.Length; i++)
                    if (string.Equals(args[i], "--font", StringComparison.OrdinalIgnoreCase)) fonts.Add(args[i + 1]);
                var r = Diagnostics.Run(new Request { Type = "selfDiagnostics", Id = 1, Fonts = fonts }, new FontCatalog());
                string text = Diagnostics.ToText(r);
                try { File.WriteAllText(Path.Combine(OutDir(args), "diagnostics.txt"), text, new UTF8Encoding(false)); } catch { /* console only */ }
                Emit(text);
                code = r.Probes?.Any(p => p.Note?.StartsWith("FAILED") == true) == true ? 2 : 0;
            }
            catch (Exception e) { Emit("diagnostics crashed: " + e); }
            app.Shutdown(code);
        }));
    }

    private static string OutDir(string[] args)
    {
        string dir = Environment.CurrentDirectory;
        int oi = Array.FindIndex(args, a => string.Equals(a, "--out", StringComparison.OrdinalIgnoreCase));
        if (oi >= 0 && oi + 1 < args.Length) dir = args[oi + 1];
        try { Directory.CreateDirectory(dir); } catch { dir = Path.GetTempPath(); }
        return dir;
    }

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

        // ---- Grid shorthand polyfill (forced on, so it is exercised on every runtime) + fonts section
        bool gridOk = false, fontsOk = false;
        try
        {
            var gr = renderer.Render(new Request
            {
                Type = "render", Id = 2, XamlText = GridSample, Dpi = 96, Background = "white",
                Options = new RenderOptions { PngInlineLimitKb = 1_000_000, TempDir = dir, GridShorthand = "always" },
            }, () => false);
            gridOk = gr.Ok && (gr.Elements?.Count(e => e.Type == "Border") ?? 0) == 2 && (gr.Elements?.FirstOrDefault(e => e.Type == "TextBlock")?.X ?? 0) > 100;
            if (!string.IsNullOrEmpty(gr.PngBase64)) File.WriteAllBytes(Path.Combine(dir, "selftest-grid.png"), Convert.FromBase64String(gr.PngBase64));
            Emit("SELFTEST GRID " + (gridOk ? "OK" : "FAILED " + (gr.Error?.Message ?? "unexpected layout")) + " (warnings: " + string.Join(" | ", gr.Warnings ?? new List<string>()) + ")");
        }
        catch (Exception e) { Emit("SELFTEST GRID FAILED " + e); }
        try
        {
            var dr = Diagnostics.Run(new Request { Type = "selfDiagnostics", Id = 3, Fonts = new List<string> { "Segoe UI", "Consolas", "Tahoma" } }, new FontCatalog());
            File.WriteAllText(Path.Combine(dir, "selftest-fonts.txt"), Diagnostics.ToText(dr), new UTF8Encoding(false));
            fontsOk = dr.Ok && dr.Probes!.Any(p => p.Font == "Segoe UI" && p.Width > 0) && !dr.Probes!.Any(p => p.Note?.StartsWith("FAILED") == true);
            Emit("SELFTEST FONTS " + (fontsOk ? "OK" : "FAILED") + " (see selftest-fonts.txt)");
        }
        catch (Exception e) { Emit("SELFTEST FONTS FAILED " + e); }

        string json = Json.SerializeIndented(r);
        try { File.WriteAllText(Path.Combine(dir, "selftest.json"), json, new UTF8Encoding(false)); } catch { /* ignore */ }
        Emit(json + Environment.NewLine + (r.Ok && wrote ? "SELFTEST OK -> " + pngPath : "SELFTEST FAILED"));
        return r.Ok && wrote && gridOk && fontsOk ? 0 : 1;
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
