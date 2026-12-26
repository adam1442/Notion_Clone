using System.Diagnostics;
using System.Text;

namespace ProfilerPlayground.Scenarios;

/// <summary>Nothing is planted here. Compare the other scenarios with this one.</summary>
public static class HealthyBaseline
{
    public static async Task RunAsync(bool fix)
    {
        var watch = Stopwatch.StartNew();
        var text = new StringBuilder();
        while (watch.Elapsed < TimeSpan.FromSeconds(7))
        {
            await Task.Run(() =>
            {
                text.Clear();
                for (var i = 0; i < 500; i++) text.Append(i).Append(';');
            });
            await Task.Delay(100);
        }
    }
}
