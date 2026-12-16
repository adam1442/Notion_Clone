using System.Globalization;
using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Win32;
using PaintApp.Core.Perf;

namespace PaintApp.Wpf;

/// <summary>
/// Lesson 42: Help ▸ Performance lab…, as a window made of code (no XAML: one less thing to get wrong on a machine we cannot run).
/// It runs the SAME scenarios and the SAME <see cref="PerfRunner"/> as the unit tests and as tools/PaintApp.Bench, on a pool thread, so the window stays alive.
/// NOT RUN on Windows. Debts: no chart; the lab competes with whatever else is running (do not draw while it runs); Windows numbers have never been compared with the Linux ones in the lesson.
/// </summary>
public sealed class PerfLabWindow : Window
{
    private readonly List<CheckBox> _boxes = [];
    private readonly TextBox _iterations = new() { Text = "9", Width = 40, Margin = new Thickness(4, 0, 12, 0) };
    private readonly TextBox _seed = new() { Text = "1", Width = 60, Margin = new Thickness(4, 0, 12, 0) };
    private readonly TextBlock _warnings = new() { Foreground = Brushes.DarkOrange, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 6) };
    private readonly TextBlock _status = new() { Margin = new Thickness(0, 6, 0, 0), Text = "Tick the scenarios and press Run selected." };
    private readonly TextBox _output = new()
    {
        IsReadOnly = true,
        FontFamily = new FontFamily("Consolas, Courier New"),
        HorizontalScrollBarVisibility = ScrollBarVisibility.Auto,
        VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
        TextWrapping = TextWrapping.NoWrap,
    };

    private readonly Button _run = new() { Content = "Run selected", Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0) };
    private readonly Button _cancel = new() { Content = "Cancel", IsEnabled = false, Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0) };
    private readonly Button _phases = new() { Content = "Phases of a stroke", Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0), ToolTip = "Begin / Extend / End / Undo of each ticked brush row: where the time and the bytes go." };
    private readonly Button _save = new() { Content = "Save baseline…", IsEnabled = false, Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0) };
    private readonly Button _compare = new() { Content = "Compare with baseline…", IsEnabled = false, Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0) };
    private readonly Button _copy = new() { Content = "Copy report", Padding = new Thickness(10, 3, 10, 3) };

    private CancellationTokenSource? _cts;
    private IReadOnlyList<PerfResult> _results = [];
    private MachineInfo _machine = MachineInfo.Capture();
    private ulong _lastSeed = 1;

    public PerfLabWindow()
    {
        Title = "Performance lab (lesson 42)";
        Width = 980;
        Height = 720;
        WindowStartupLocation = WindowStartupLocation.CenterOwner;

        var list = new StackPanel { Margin = new Thickness(0, 0, 10, 0) };
        string group = "";
        foreach (PerfScenario scenario in PerfCatalog.All)
        {
            if (scenario.Group != group)
            {
                group = scenario.Group;
                list.Children.Add(new TextBlock { Text = group.ToUpperInvariant(), FontWeight = FontWeights.SemiBold, Margin = new Thickness(0, 8, 0, 2) });
            }

            var box = new CheckBox { Content = $"{scenario.Id} — {scenario.Title}", IsChecked = true, Tag = scenario, ToolTip = $"Lessons {scenario.Lessons}" };
            _boxes.Add(box);
            list.Children.Add(box);
        }

        var left = new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Width = 400 };

        var optionRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        optionRow.Children.Add(new TextBlock { Text = "Iterations", VerticalAlignment = VerticalAlignment.Center });
        optionRow.Children.Add(_iterations);
        optionRow.Children.Add(new TextBlock { Text = "Seed", VerticalAlignment = VerticalAlignment.Center });
        optionRow.Children.Add(_seed);

        var buttons = new WrapPanel { Margin = new Thickness(0, 0, 0, 6) };
        foreach (Button b in new[] { _run, _cancel, _phases, _save, _compare, _copy }) buttons.Children.Add(b);

        var top = new StackPanel();
        top.Children.Add(_warnings);
        top.Children.Add(optionRow);
        top.Children.Add(buttons);

        var right = new DockPanel();
        DockPanel.SetDock(top, Dock.Top);
        DockPanel.SetDock(_status, Dock.Bottom);
        right.Children.Add(top);
        right.Children.Add(_status);
        right.Children.Add(_output);

        var root = new DockPanel { Margin = new Thickness(10) };
        DockPanel.SetDock(left, Dock.Left);
        root.Children.Add(left);
        root.Children.Add(right);
        Content = root;

        IReadOnlyList<string> warnings = PerfEnvironment.Warnings(_machine, Environment.GetEnvironmentVariable("PAINTAPP_SURFACE"));
        _warnings.Text = string.Join(Environment.NewLine, warnings.Select(w => "⚠ " + w));
        _warnings.Visibility = warnings.Count == 0 ? Visibility.Collapsed : Visibility.Visible;
        _output.Text = "Do not draw in the main window while the lab runs: both would compete for the same cores." + Environment.NewLine +
                       "Times are only comparable between runs on THIS machine in the same build (Release, no debugger).";

        _run.Click += OnRun;
        _cancel.Click += (_, _) => _cts?.Cancel();
        _phases.Click += OnPhases;
        _save.Click += OnSave;
        _compare.Click += OnCompare;
        _copy.Click += (_, _) =>
        {
            if (!string.IsNullOrEmpty(_output.Text)) Clipboard.SetText(_output.Text);
        };
        Closing += (_, _) => _cts?.Cancel();
    }

    private PerfScenario[] Picked() => [.. _boxes.Where(b => b.IsChecked == true).Select(b => (PerfScenario)b.Tag)];

    private bool TryOptions(out PerfOptions options)
    {
        options = new PerfOptions();
        if (!int.TryParse(_iterations.Text, NumberStyles.None, CultureInfo.InvariantCulture, out int iterations) || iterations is < 1 or > 1000)
        {
            _status.Text = "Iterations must be a whole number from 1 to 1000.";
            return false;
        }

        if (!ulong.TryParse(_seed.Text, NumberStyles.None, CultureInfo.InvariantCulture, out ulong seed))
        {
            _status.Text = "Seed must be a whole number, 0 or more.";
            return false;
        }

        options = new PerfOptions { Iterations = iterations, Seed = seed };
        _lastSeed = seed;
        return true;
    }

    private void SetBusy(bool busy)
    {
        _run.IsEnabled = !busy;
        _phases.IsEnabled = !busy;
        _cancel.IsEnabled = busy;
        _save.IsEnabled = !busy && _results.Count > 0;
        _compare.IsEnabled = !busy && _results.Count > 0;
    }

    private async void OnRun(object sender, RoutedEventArgs e)
    {
        if (!TryOptions(out PerfOptions options)) return;
        PerfScenario[] picked = Picked();
        if (picked.Length == 0)
        {
            _status.Text = "Tick at least one scenario.";
            return;
        }

        SetBusy(true);
        _cts = new CancellationTokenSource();
        CancellationToken token = _cts.Token;
        try
        {
            var progress = new Progress<string>(message => _status.Text = message);                 // created on the UI thread: reports come back to it
            _results = await Task.Run(() => PerfRunner.MeasureAll(picked, options, progress, token));
            _machine = MachineInfo.Capture();
            _output.Text = PerfReport.ToText(_results, _machine, PerfEnvironment.Warnings(_machine, Environment.GetEnvironmentVariable("PAINTAPP_SURFACE")));
            _status.Text = $"Done: {_results.Count} scenarios, {options.Iterations} measured runs each.";
        }
        catch (OperationCanceledException) { _status.Text = "Cancelled."; }
        catch (Exception ex)
        {
            _status.Text = "The lab failed: " + ex.Message;
            _output.Text = ex.ToString();
        }
        finally
        {
            _cts.Dispose();
            _cts = null;
            SetBusy(false);
        }
    }

    private async void OnPhases(object sender, RoutedEventArgs e)
    {
        if (!TryOptions(out PerfOptions options)) return;
        PerfScenario[] picked = Picked();
        SetBusy(true);
        try
        {
            string text = await Task.Run(() =>
            {
                var sb = new StringBuilder("Phases of one stroke (one warmed-up run each; the same StrokeMeter the status bar uses)\n\n");
                foreach (PerfScenario scenario in picked)
                {
                    using IPerfCase perfCase = scenario.Create(options.Seed);
                    if (perfCase is not IPhasedPerfCase phased) continue;
                    sb.AppendLine($"{scenario.Id}  ({perfCase.Units} {perfCase.UnitName}s)");
                    foreach (PhaseCost c in phased.Phases())
                        sb.AppendLine($"    {c.Phase,-7} {c.Ms.ToString("0.000", CultureInfo.InvariantCulture),9} ms {(c.Bytes / 1024.0).ToString("0.0", CultureInfo.InvariantCulture),10} KiB");
                }

                return sb.ToString();
            });
            _output.Text = text.Contains("ms") ? text : "None of the ticked scenarios is a stroke (tick a brush.* row).";
            _status.Text = "Phases done.";
        }
        catch (Exception ex)
        {
            _status.Text = "The phase run failed: " + ex.Message;
        }
        finally { SetBusy(false); }
    }

    private void OnSave(object sender, RoutedEventArgs e)
    {
        var dialog = new SaveFileDialog { Filter = "Performance baseline (*.json)|*.json", FileName = "paintapp-baseline.json" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            File.WriteAllText(dialog.FileName, PerfBaseline.From(_results, _machine, _lastSeed, DateTimeOffset.UtcNow).ToJson());
            _status.Text = "Baseline saved: " + dialog.FileName;
        }
        catch (IOException ex) { _status.Text = "Could not save: " + ex.Message; }
        catch (UnauthorizedAccessException ex) { _status.Text = "Could not save: " + ex.Message; }
    }

    private void OnCompare(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFileDialog { Filter = "Performance baseline (*.json)|*.json" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            PerfBaseline baseline = PerfBaseline.FromJson(File.ReadAllText(dialog.FileName));
            IReadOnlyList<PerfDelta> deltas = PerfComparer.Compare(baseline, _results, _machine);       // a partial run is normal here: missing rows are not reported
            _output.Text = PerfReport.ToText(_results, _machine) + Environment.NewLine + PerfReport.ToText(deltas);
            int bad = deltas.Count(d => d.IsRegression);
            _status.Text = bad == 0 ? "No regression against " + Path.GetFileName(dialog.FileName) : $"{bad} regression(s). On a busy PC run again before believing a Slower row.";
        }
        catch (FormatException ex) { _status.Text = ex.Message; }
        catch (IOException ex) { _status.Text = "Could not read: " + ex.Message; }
    }
}
