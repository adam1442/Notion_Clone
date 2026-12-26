using System.Windows;
using System.Windows.Threading;

namespace ProfilerPlayground.Scenarios;

/// <summary>An application-wide event, like a "theme changed" notification.</summary>
public static class AppEvents
{
    public static event EventHandler? SettingsChanged;
    public static void Raise() => SettingsChanged?.Invoke(null, EventArgs.Empty);
}

public sealed class PreviewWindow : Window
{
    private readonly byte[] _thumbnail = new byte[500_000];

    public PreviewWindow(bool fix)
    {
        Title = "Preview";
        Width = 160;
        Height = 90;
        ShowActivated = false;
        ShowInTaskbar = false;

        // PLANTED PROBLEM: the static event keeps every window alive, even after Close().
        AppEvents.SettingsChanged += OnSettingsChanged;

        // FIX: unsubscribe when the window closes.
        if (fix) Closed += (_, _) => AppEvents.SettingsChanged -= OnSettingsChanged;
    }

    private void OnSettingsChanged(object? sender, EventArgs e) => Title = $"Preview ({_thumbnail.Length} bytes)";
}

public static class LeakyWindow
{
    public static async Task RunAsync(bool fix)
    {
        for (var i = 0; i < 20; i++)
        {
            var window = new PreviewWindow(fix);
            window.Show();
            await Dispatcher.Yield(DispatcherPriority.Background);
            window.Close();
            await Task.Delay(100);
        }
    }
}
