using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;

// A button handler blocks the UI thread for ~800 ms; --healthy does the same work off the UI thread.
var healthy = args.Contains("--healthy");
return Fixture.Run("UiFreeze", args, new { freezeMs = healthy ? 0 : 800, toleranceMs = 100, method = healthy ? null : "Handlers.OnClickBlocking" }, () =>
{
    var longestGapMs = 0L;
    var thread = new Thread(() =>
    {
        var button = new Button { Content = "Work" };
        var window = new Window { Content = button, Width = 200, Height = 100, ShowActivated = false };
        button.Click += healthy ? Handlers.OnClickAsync : Handlers.OnClickBlocking;
        // A 20 ms heartbeat measures what the UI thread really did.
        var beat = Stopwatch.StartNew();
        var timer = new DispatcherTimer(DispatcherPriority.Send) { Interval = TimeSpan.FromMilliseconds(20) };
        timer.Tick += (_, _) => { longestGapMs = Math.Max(longestGapMs, beat.ElapsedMilliseconds); beat.Restart(); };
        window.Loaded += async (_, _) =>
        {
            timer.Start();
            await Task.Delay(500);
            beat.Restart();
            button.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent));
            await Task.Delay(1500);
            window.Close();
            Dispatcher.CurrentDispatcher.InvokeShutdown();
        };
        window.Show();
        Dispatcher.Run();
    });
    thread.SetApartmentState(ApartmentState.STA);
    thread.Start();
    thread.Join();
    return new { longestGapMs };
});

internal static class Handlers
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void OnClickBlocking(object sender, RoutedEventArgs e) => Thread.Sleep(800);

    public static async void OnClickAsync(object sender, RoutedEventArgs e) => await Task.Run(() => Thread.Sleep(800));
}
