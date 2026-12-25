using System.Runtime.CompilerServices;

// Blocks more pool threads than the pool starts with on async work that itself needs the pool (sync-over-async).
var blockers = Environment.ProcessorCount * 4;
return Fixture.Run("ThreadPoolStarve", args, new { blockedWorkItems = blockers, starved = true, method = "Starver.Block" }, () =>
{
    var work = Enumerable.Range(0, blockers).Select(_ => Task.Run(Starver.Block)).ToArray();
    Task.WaitAll(work);
    return new { threads = ThreadPool.ThreadCount };
});

internal static class Starver
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void Block() => Slow().Wait();

    private static async Task Slow() => await Task.Delay(200);
}
