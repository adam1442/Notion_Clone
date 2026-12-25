using System.Runtime.CompilerServices;

// Many threads parked in deep stacks: the sample profiler samples every one of them, which produces a very large
// trace. Used to measure the memory and time of the analysis; there is no expected ratio.
var seconds = Fixture.Number(args, "--seconds", 10);
var threads = Fixture.Number(args, "--threads", 64);
return Fixture.Run("SampleStorm", args, new { threads, seconds }, () =>
{
    using var stop = new ManualResetEventSlim();
    var all = Enumerable.Range(0, threads).Select(i => new Thread(() => Storm.Down(5 + i % 40, stop)) { IsBackground = true }).ToArray();
    foreach (var t in all) t.Start();
    Thread.Sleep(seconds * 1000);
    stop.Set();
    foreach (var t in all) t.Join();
    return null;
});

internal static class Storm
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static int Down(int depth, ManualResetEventSlim stop)
    {
        if (depth == 0) { stop.Wait(); return 0; }
        return Down(depth - 1, stop) + 1;
    }
}
