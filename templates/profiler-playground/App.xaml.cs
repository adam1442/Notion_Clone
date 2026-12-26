using System.Windows;
using ProfilerPlayground.Scenarios;

namespace ProfilerPlayground;

public partial class App : Application
{
    private async void OnStartup(object sender, StartupEventArgs e)
    {
        var window = new MainWindow();
        MainWindow = window;
        window.Show();

        // Test hook: ProfilerPlayground --auto <scenario> [--fix] [--delay seconds] [--hold seconds]
        var id = Option(e.Args, "--auto");
        if (id is null) return;
        var scenario = ScenarioList.All.FirstOrDefault(s => s.Id == id);
        if (scenario is null) { Shutdown(2); return; }
        Console.WriteLine("READY");
        await Task.Delay(TimeSpan.FromSeconds(Number(e.Args, "--delay", 2)));
        await scenario.Run(e.Args.Contains("--fix"));
        Console.WriteLine("DONE");
        await Task.Delay(TimeSpan.FromSeconds(Number(e.Args, "--hold", 2)));
        Shutdown();
    }

    private static string? Option(string[] args, string name)
    {
        var i = Array.IndexOf(args, name);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    private static int Number(string[] args, string name, int fallback) =>
        int.TryParse(Option(args, name), out var n) ? n : fallback;
}
