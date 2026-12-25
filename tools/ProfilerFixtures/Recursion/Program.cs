using System.Runtime.CompilerServices;

// All time is spent in Recurse.Down, 200 frames deep: its inclusive share must be ≤ 100 %, not 200 × 100 %.
var seconds = Fixture.Number(args, "--seconds", 3);
return Fixture.Run("Recursion", args, new { depth = 200, method = "Recurse.Down", maxInclusivePercent = 100 }, () =>
{
    var clock = System.Diagnostics.Stopwatch.StartNew();
    ulong sink = 0;
    while (clock.Elapsed.TotalSeconds < seconds) sink += Recurse.Down(200);
    return new { sink };
});

internal static class Recurse
{
    [MethodImpl(MethodImplOptions.NoInlining | MethodImplOptions.AggressiveOptimization)]
    public static ulong Down(int depth)
    {
        ulong x = (ulong)depth;
        for (var i = 0; i < 2000; i++) x = x * 6364136223846793005UL + 1;
        // Not a tail call: the result is used after the call returns.
        return depth == 0 ? x : Down(depth - 1) + x;
    }
}
