using System.Runtime.CompilerServices;

// Only waiting: must show up as waiting, never as CPU work.
var ms = Fixture.Number(args, "--ms", 1500);
return Fixture.Run("SleepWait", args, new { sleepMs = ms, delayMs = ms, lockWaitMs = ms, cpuPercentMax = 10 }, () =>
{
    Waits.Sleep(ms);
    Waits.Delay(ms);
    Waits.LockWait(ms);
    return null;
});

internal static class Waits
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void Sleep(int ms) => Thread.Sleep(ms);

    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void Delay(int ms) => Task.Delay(ms).Wait();

    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void LockWait(int ms)
    {
        var gate = new object();
        using var held = new ManualResetEventSlim();
        var owner = new Thread(() => { lock (gate) { held.Set(); Thread.Sleep(ms); } });
        owner.Start();
        held.Wait();
        lock (gate) { }
        owner.Join();
    }
}
