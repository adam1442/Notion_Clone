using System.Diagnostics;
using System.Runtime.CompilerServices;

namespace ProfilerPlayground.Scenarios;

public static class SlowReport
{
    public static async Task RunAsync(bool fix)
    {
        for (var page = 0; page < 4; page++)
        {
            // PLANTED PROBLEM: heavy work runs on the UI thread, so the window cannot react.
            // FIX: run it on a background thread and await the result.
            if (fix) await Task.Run(BuildReportPage);
            else BuildReportPage();
            await Task.Delay(500);
        }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private static double BuildReportPage()
    {
        var watch = Stopwatch.StartNew();
        double total = 0;
        while (watch.ElapsedMilliseconds < 1200)
            for (var i = 1; i < 10_000; i++) total += Math.Sqrt(i) * Math.Sin(i);
        return total;
    }
}
