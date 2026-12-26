using System.Runtime.CompilerServices;

// 4 threads take one Monitor lock 25 times each and hold it for 10 ms: ≈ 1 s of serialised holding, 100 acquisitions.
return Fixture.Run("Contention", args, new { threads = 4, acquisitionsPerThread = 25, holdMs = 10, minTotalHoldMs = 1000, method = "Locker.Fight" }, () =>
{
    var threads = Enumerable.Range(0, 4).Select(_ => new Thread(Locker.Fight)).ToList();
    threads.ForEach(t => t.Start());
    threads.ForEach(t => t.Join());
    return new { contentions = Monitor.LockContentionCount };
});

internal static class Locker
{
    private static readonly object Gate = new();

    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void Fight()
    {
        for (var i = 0; i < 25; i++)
            lock (Gate) Thread.Sleep(10);
    }
}
