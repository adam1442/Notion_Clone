using System.Diagnostics;
using System.Runtime.CompilerServices;

// HotA does exactly 3 × the iterations of HotB with the same kernel, so CPU time splits 75 % / 25 %.
// --seconds S (default 6) sizes the number of rounds; the ratio does not depend on it.
var seconds = Fixture.Number(args, "--seconds", 6);
return Fixture.Run("CpuRatio", args, new { hotAPercent = 75, hotBPercent = 25, tolerancePoints = 5, iterationRatio = 3 }, () =>
{
    var clock = Stopwatch.StartNew();
    long rounds = 0;
    ulong sink = 0;
    while (clock.Elapsed.TotalSeconds < seconds)
    {
        sink += Work.HotA(3_000_000);
        sink += Work.HotB(1_000_000);
        rounds++;
    }
    return new { rounds, sink };
});

internal static class Work
{
    // Two copies of the same kernel on purpose: they must stay two separate methods in a profile.
    [MethodImpl(MethodImplOptions.NoInlining | MethodImplOptions.AggressiveOptimization)]
    public static ulong HotA(int iterations)
    {
        ulong x = 17;
        for (var i = 0; i < iterations; i++) x = x * 6364136223846793005UL + 1442695040888963407UL;
        return x;
    }

    [MethodImpl(MethodImplOptions.NoInlining | MethodImplOptions.AggressiveOptimization)]
    public static ulong HotB(int iterations)
    {
        ulong x = 31;
        for (var i = 0; i < iterations; i++) x = x * 6364136223846793005UL + 1442695040888963407UL;
        return x;
    }
}
