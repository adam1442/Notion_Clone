using System.Diagnostics;

namespace ProfilerPlayground.Scenarios;

public static class ExceptionControlFlow
{
    public static Task RunAsync(bool fix) => Task.Run(async () =>
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < TimeSpan.FromSeconds(7))
        {
            for (var i = 0; i < 100; i++)
            {
                if (fix) int.TryParse("not a number", out _);   // FIX: ask instead of catching.
                else ParseWithCatch("not a number");
            }
            await Task.Delay(50);
        }
    });

    private static int ParseWithCatch(string text)
    {
        // PLANTED PROBLEM: an exception for an expected case. Throwing is slow.
        try { return int.Parse(text); }
        catch (FormatException) { return 0; }
    }
}
