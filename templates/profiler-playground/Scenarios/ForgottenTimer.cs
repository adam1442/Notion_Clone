using System.Windows.Controls;
using System.Windows.Threading;

namespace ProfilerPlayground.Scenarios;

/// <summary>A panel that refreshes itself, like a small dashboard.</summary>
public sealed class LivePanel : UserControl
{
    private readonly byte[] _history = new byte[300_000];
    private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromMilliseconds(500) };

    public LivePanel()
    {
        // PLANTED PROBLEM: a running DispatcherTimer keeps its panel alive.
        _timer.Tick += OnTick;
        _timer.Start();
    }

    public void Close(bool fix)
    {
        if (!fix) return;
        _timer.Stop();          // FIX: stop the timer when the panel goes away.
        _timer.Tick -= OnTick;
    }

    private void OnTick(object? sender, EventArgs e) => Content = $"{DateTime.Now:T} ({_history.Length})";
}

public static class ForgottenTimer
{
    public static async Task RunAsync(bool fix)
    {
        for (var i = 0; i < 20; i++)
        {
            var panel = new LivePanel();
            await Task.Delay(100);
            panel.Close(fix);   // The app forgets the panel here.
        }
    }
}
