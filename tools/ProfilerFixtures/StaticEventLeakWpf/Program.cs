using System.Windows;
using System.Windows.Threading;

// Windows that subscribe to a static event stay reachable after they are closed.
// --unsubscribe: the control run. Each window removes its handler on Closed, so nothing keeps it.
const int Windows = 20;
var unsubscribe = args.Contains("--unsubscribe");
return Fixture.Run("StaticEventLeakWpf", args, new { leakedWindows = Windows, leakedType = "LeakyWindow", root = "static event Theme.Changed", suspected = true }, () =>
{
    var alive = 0;
    var thread = new Thread(() =>
    {
        for (var i = 0; i < Windows; i++)
        {
            var window = new LeakyWindow { ShowActivated = false, Width = 100, Height = 100 };
            if (unsubscribe) window.Closed += (_, _) => window.Unsubscribe();
            window.Show();
            window.Close();
        }
        Dispatcher.CurrentDispatcher.Invoke(() => { }, DispatcherPriority.ContextIdle);
        GC.Collect();
        alive = Theme.Count;
    });
    thread.SetApartmentState(ApartmentState.STA);
    thread.Start();
    thread.Join();
    return new { alive };
});

internal static class Theme
{
    public static event EventHandler? Changed;
    public static int Count => Changed?.GetInvocationList().Length ?? 0;
}

internal sealed class LeakyWindow : Window
{
    public LeakyWindow() => Theme.Changed += OnThemeChanged;
    public void Unsubscribe() => Theme.Changed -= OnThemeChanged;
    private void OnThemeChanged(object? sender, EventArgs e) => Title = "changed";
}
